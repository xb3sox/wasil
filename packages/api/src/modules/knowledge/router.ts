import { Hono } from "hono";
import { createHash } from "node:crypto";
import * as z from "zod";

import { and, desc, eq } from "@workspace/db";
import { agent, dataSource, ingestionJob } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { generateId, HttpException } from "@workspace/shared/utils";
import { getDeleteUrl, getUploadUrl } from "@workspace/storage/server";

import {
  enforceAuth,
  enforceMembership,
  enforceOrganizationPermission,
  validate,
} from "../../middleware";
import { processSourceIngestion } from "./indexer";
import { createPgVectorStore } from "./vector-store";

const MAX_PDF_BYTES = 25 * 1024 * 1024;
const MAX_SOURCES_PER_AGENT = 50;

const uploadUrlInputSchema = z.object({
  filename: z.string().trim().min(1).max(255),
  contentType: z.literal("application/pdf"),
  sizeBytes: z.number().int().positive().max(MAX_PDF_BYTES),
});

function sanitizeFilename(filename: string): string {
  return filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}

async function assertAgentInWorkspace(workspaceId: string, agentId: string) {
  const [found] = await db
    .select({ id: agent.id })
    .from(agent)
    .where(and(eq(agent.id, agentId), eq(agent.workspaceId, workspaceId)))
    .limit(1);

  if (!found) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.not_found",
      message: "Agent not found",
    });
  }
  return found;
}

export const knowledgeRouter = new Hono()
  .use(enforceAuth)
  .get(
    "/",
    (c, next) =>
      enforceMembership({
        organizationId: c.req.param("id") ?? "",
      })(c, next),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      await assertAgentInWorkspace(workspaceId, agentId);

      const sources = await db
        .select()
        .from(dataSource)
        .where(
          and(
            eq(dataSource.workspaceId, workspaceId),
            eq(dataSource.agentId, agentId),
          ),
        )
        .orderBy(desc(dataSource.createdAt));

      return c.json({ sources });
    },
  )
  .post(
    "/upload-url",
    (c, next) =>
      enforceOrganizationPermission({
        organizationId: c.req.param("id"),
        permissions: { knowledge: ["create"] },
      })(c, next),
    validate("json", uploadUrlInputSchema),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const { filename, contentType, sizeBytes } = c.req.valid("json");

      await assertAgentInWorkspace(workspaceId, agentId);

      const existingSources = await db
        .select({ id: dataSource.id })
        .from(dataSource)
        .where(
          and(
            eq(dataSource.workspaceId, workspaceId),
            eq(dataSource.agentId, agentId),
          ),
        );

      if (existingSources.length >= MAX_SOURCES_PER_AGENT) {
        throw new HttpException(HttpStatusCode.BAD_REQUEST, {
          code: "knowledge.source_limit_reached",
          message: `Maximum ${MAX_SOURCES_PER_AGENT} sources per agent in MVP`,
        });
      }

      const sourceId = generateId();
      const safeName = sanitizeFilename(filename);
      const storagePath = `${workspaceId}/sources/${agentId}/${sourceId}-${safeName}`;
      const placeholderHash = createHash("sha256")
        .update(`${workspaceId}:${sourceId}:${safeName}:${sizeBytes}`)
        .digest("hex");

      await db.insert(dataSource).values({
        id: sourceId,
        workspaceId,
        agentId,
        type: "file",
        name: filename,
        status: "pending",
        storagePath,
        contentHash: placeholderHash,
        metadata: { sizeBytes, contentType },
      });

      try {
        const { url: uploadUrl } = await getUploadUrl({
          path: storagePath,
          contentType,
          contentLength: sizeBytes,
        });

        logger.info(
          { workspaceId, agentId, sourceId, action: "source.upload_initiated" },
          "Knowledge upload URL generated",
        );

        return c.json({ sourceId, uploadUrl, storagePath }, 201);
      } catch (error) {
        await db.delete(dataSource).where(eq(dataSource.id, sourceId));
        throw error;
      }
    },
  )
  .post(
    "/:sourceId/process",
    (c, next) =>
      enforceOrganizationPermission({
        organizationId: c.req.param("id"),
        permissions: { knowledge: ["create"] },
      })(c, next),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const sourceId = c.req.param("sourceId") ?? "";

      await assertAgentInWorkspace(workspaceId, agentId);

      const [source] = await db
        .select()
        .from(dataSource)
        .where(
          and(
            eq(dataSource.id, sourceId),
            eq(dataSource.workspaceId, workspaceId),
            eq(dataSource.agentId, agentId),
          ),
        )
        .limit(1);

      if (!source) {
        throw new HttpException(HttpStatusCode.NOT_FOUND, {
          code: "error.not_found",
          message: "Source not found",
        });
      }

      if (source.status === "indexing") {
        throw new HttpException(HttpStatusCode.CONFLICT, {
          code: "knowledge.already_indexing",
          message: "Source is already indexing",
        });
      }

      const [job] = await db
        .insert(ingestionJob)
        .values({
          workspaceId,
          sourceId: source.id,
          idempotencyKey: `${source.id}:${source.contentHash}`,
          status: "processing",
          attempts: 1,
          startedAt: new Date(),
        })
        .returning();

      const outcome = await processSourceIngestion({
        workspaceId,
        sourceId: source.id,
        jobId: job?.id,
        retryOnFailure: false,
      });

      return c.json(
        {
          jobId: job?.id,
          ...outcome,
        },
        outcome.status === "ready" ? 200 : 422,
      );
    },
  )
  .delete(
    "/:sourceId",
    (c, next) =>
      enforceOrganizationPermission({
        organizationId: c.req.param("id"),
        permissions: { knowledge: ["delete"] },
      })(c, next),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const sourceId = c.req.param("sourceId") ?? "";

      const [source] = await db
        .select()
        .from(dataSource)
        .where(
          and(
            eq(dataSource.id, sourceId),
            eq(dataSource.workspaceId, workspaceId),
            eq(dataSource.agentId, agentId),
          ),
        )
        .limit(1);

      if (!source) {
        throw new HttpException(HttpStatusCode.NOT_FOUND, {
          code: "error.not_found",
          message: "Source not found",
        });
      }

      const vectorStore = createPgVectorStore();
      await vectorStore.deleteBySource(workspaceId, source.id);

      if (source.storagePath) {
        try {
          const { url } = await getDeleteUrl({ path: source.storagePath });
          await fetch(url, { method: "DELETE" });
        } catch (error) {
          logger.warn(
            { error, sourceId: source.id },
            "S3 cleanup failed during source deletion",
          );
        }
      }

      await db
        .delete(dataSource)
        .where(
          and(
            eq(dataSource.id, source.id),
            eq(dataSource.workspaceId, workspaceId),
          ),
        );

      return c.json({ deleted: true, sourceId: source.id });
    },
  );
