import { Hono } from "hono";
import { createHash } from "node:crypto";
import * as z from "zod";

import { and, desc, eq } from "@workspace/db";
import { dataSource, ingestionJob } from "@workspace/db/schema";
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
import { assertAgentInWorkspace } from "../chat/service";
import { processSourceIngestion } from "./indexer";
import { createPgVectorStore } from "./vector-store";

import type { SourceOverrideMetadata } from "./indexer";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_SOURCES_PER_AGENT = 50;

const supportedUploadContentTypes = z.enum([
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
]);

const uploadUrlInputSchema = z.object({
  filename: z.string().trim().min(1).max(255),
  contentType: supportedUploadContentTypes,
  sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
});

const inlineSourceInputSchema = z.object({
  name: z.string().trim().min(1).max(255),
  type: z.enum(["text", "qa", "file"]).default("text"),
  contentType: z
    .enum([
      "text/plain",
      "text/markdown",
      "text/csv",
      "application/json",
      "application/x-qa+json",
    ])
    .default("text/plain"),
  content: z.string().trim().min(1).max(500_000),
  sourceId: z.string().min(1).max(128).optional(),
});

function sanitizeFilename(filename: string): string {
  return filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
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
    "/inline",
    (c, next) =>
      enforceOrganizationPermission({
        organizationId: c.req.param("id"),
        permissions: { knowledge: ["create"] },
      })(c, next),
    validate("json", inlineSourceInputSchema),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const body = c.req.valid("json");

      await assertAgentInWorkspace(workspaceId, agentId);

      const contentBuffer = Buffer.from(body.content, "utf8");
      const incomingHash = createHash("sha256")
        .update(contentBuffer)
        .digest("hex");

      let targetSourceId: string;
      let statusCode: 200 | 201 = 201;
      let overrideMeta: SourceOverrideMetadata | undefined;

      if (body.sourceId) {
        const [existing] = await db
          .select()
          .from(dataSource)
          .where(
            and(
              eq(dataSource.id, body.sourceId),
              eq(dataSource.workspaceId, workspaceId),
              eq(dataSource.agentId, agentId),
            ),
          )
          .limit(1);

        if (!existing) {
          throw new HttpException(HttpStatusCode.NOT_FOUND, {
            code: "error.not_found",
            message: "Source not found",
          });
        }

        const [activeJob] = await db
          .select({ id: ingestionJob.id })
          .from(ingestionJob)
          .where(
            and(
              eq(ingestionJob.sourceId, existing.id),
              eq(ingestionJob.status, "processing"),
            ),
          )
          .limit(1);

        if (existing.status === "indexing" || activeJob) {
          throw new HttpException(HttpStatusCode.CONFLICT, {
            code: "knowledge.already_indexing",
            message: "Source is already indexing",
          });
        }

        overrideMeta = {
          name: body.name,
          type: body.type,
          contentType: body.contentType,
          sizeBytes: contentBuffer.byteLength,
        };
        targetSourceId = existing.id;
        statusCode = 200;
      } else {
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

        targetSourceId = generateId();
        const placeholderHash = createHash("sha256")
          .update(`${workspaceId}:${targetSourceId}:${incomingHash}`)
          .digest("hex");

        await db.insert(dataSource).values({
          id: targetSourceId,
          workspaceId,
          agentId,
          type: body.type,
          name: body.name,
          status: "pending",
          contentHash: placeholderHash,
          metadata: {
            contentType: body.contentType,
            sizeBytes: contentBuffer.byteLength,
            inline: true,
          },
        });
      }

      const [job] = await db
        .insert(ingestionJob)
        .values({
          workspaceId,
          sourceId: targetSourceId,
          idempotencyKey: `${targetSourceId}:${incomingHash}:${Date.now()}`,
          status: "processing",
          attempts: 1,
          startedAt: new Date(),
        })
        .returning();

      const outcome = await processSourceIngestion({
        workspaceId,
        sourceId: targetSourceId,
        jobId: job?.id,
        fileBuffer: contentBuffer,
        retryOnFailure: false,
        overrideMeta,
      });

      return c.json(
        {
          jobId: job?.id,
          ...outcome,
        },
        outcome.status === "ready" ? statusCode : 422,
      );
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

      const [activeJob] = await db
        .select({ id: ingestionJob.id })
        .from(ingestionJob)
        .where(
          and(
            eq(ingestionJob.sourceId, source.id),
            eq(ingestionJob.status, "processing"),
          ),
        )
        .limit(1);

      if (source.status === "indexing" || activeJob) {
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

      const [activeJob] = await db
        .select({ id: ingestionJob.id })
        .from(ingestionJob)
        .where(
          and(
            eq(ingestionJob.sourceId, source.id),
            eq(ingestionJob.status, "processing"),
          ),
        )
        .limit(1);

      if (source.status === "indexing" || activeJob) {
        throw new HttpException(HttpStatusCode.CONFLICT, {
          code: "knowledge.already_indexing",
          message: "Source cannot be deleted while indexing",
        });
      }

      const vectorStore = createPgVectorStore();
      await vectorStore.deleteBySource(workspaceId, source.id);

      if (source.storagePath) {
        try {
          const { url } = await getDeleteUrl({ path: source.storagePath });
          await fetch(url, {
            method: "DELETE",
            signal: AbortSignal.timeout(5000),
          });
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
