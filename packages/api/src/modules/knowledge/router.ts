import { Hono } from "hono";
import { createHash } from "node:crypto";
import * as z from "zod";

import { and, desc, eq, inArray } from "@workspace/db";
import { dataSource, documentChunk, ingestionJob } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import {
  HttpStatusCode,
  KNOWLEDGE_MAX_FILE_BYTES,
  KNOWLEDGE_MAX_INLINE_CHARS,
  KNOWLEDGE_MAX_NAME_CHARS,
  KNOWLEDGE_UPLOAD_TYPES,
} from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { generateId, HttpException } from "@workspace/shared/utils";
import { getDeleteUrl, getUploadUrl } from "@workspace/storage/server";

import {
  enforceAuth,
  enforceVerifiedUserOnWrites,
  enforceMembership,
  enforceOrganizationPermission,
  validate,
} from "../../middleware";
import { assertWorkspaceSpendCap } from "../abuse/service";
import { isEmbeddingLive } from "../ai/provider";
import { extractRequestAuditMeta, recordAuditEvent } from "../audit/service";
import {
  assertWorkspaceStorageQuota,
  resolveWorkspaceEntitlements,
} from "../billing/entitlements";
import { assertAgentInWorkspace } from "../chat/service";
import { crawlWebsite } from "./crawler";
import { migrateAgentEmbeddings } from "./embedding-migration";
import { publicFailureReason, withPublicReason } from "./failure-reason";
import { ingestInlineKnowledgeSource, processSourceIngestion } from "./indexer";
import { createPgVectorStore } from "./vector-store";

const supportedUploadContentTypes = z.enum(KNOWLEDGE_UPLOAD_TYPES);

const uploadUrlInputSchema = z.object({
  filename: z.string().trim().min(1).max(255),
  contentType: supportedUploadContentTypes,
  sizeBytes: z.number().int().positive().max(KNOWLEDGE_MAX_FILE_BYTES),
});

const syncScheduleValueSchema = z.enum(["manual", "hourly", "daily", "weekly"]);

const inlineSourceInputSchema = z.object({
  name: z.string().trim().min(1).max(KNOWLEDGE_MAX_NAME_CHARS),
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
  content: z.string().trim().min(1).max(KNOWLEDGE_MAX_INLINE_CHARS),
  sourceId: z.string().min(1).max(128).optional(),
  syncSchedule: syncScheduleValueSchema.optional(),
});

const updateScheduleInputSchema = z.object({
  syncSchedule: syncScheduleValueSchema.nullable(),
});

const resyncSourceInputSchema = z.object({
  content: z.string().trim().min(1).max(500_000).optional(),
  purged: z.boolean().optional(),
});

const crawlSourceInputSchema = z.object({
  url: z.string().trim().url().max(2048),
  maxDepth: z.number().int().min(0).max(2).default(2),
  maxPages: z.number().int().min(1).max(50).default(50),
  syncSchedule: syncScheduleValueSchema.optional(),
});

const migrateEmbeddingsInputSchema = z.object({
  targetModel: z.string().trim().min(1).max(100),
  targetDimensions: z.number().int().positive().max(8192),
});

function sanitizeFilename(filename: string): string {
  return filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}

export const knowledgeRouter = new Hono()
  .use(enforceAuth, enforceVerifiedUserOnWrites)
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

      // The reason a source failed lives on its latest failed job. It is only
      // read for failed sources, so a healthy list costs no extra query.
      const failedIds = sources
        .filter((source) => source.status === "failed")
        .map((source) => source.id);
      const lastErrors = new Map<string, string>();
      if (failedIds.length > 0) {
        const failedJobs = await db
          .select({
            sourceId: ingestionJob.sourceId,
            errorMessage: ingestionJob.errorMessage,
          })
          .from(ingestionJob)
          .where(
            and(
              eq(ingestionJob.workspaceId, workspaceId),
              inArray(ingestionJob.sourceId, failedIds),
              eq(ingestionJob.status, "failed"),
            ),
          )
          .orderBy(desc(ingestionJob.createdAt));
        for (const job of failedJobs) {
          const reason = publicFailureReason(job.errorMessage);
          if (reason && !lastErrors.has(job.sourceId)) {
            lastErrors.set(job.sourceId, reason);
          }
        }
      }

      return c.json({
        sources: sources.map((source) => ({
          ...source,
          lastError: lastErrors.get(source.id) ?? null,
        })),
      });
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

      const [{ limits }, existingSources] = await Promise.all([
        resolveWorkspaceEntitlements(workspaceId),
        db
          .select({ id: dataSource.id })
          .from(dataSource)
          .where(
            and(
              eq(dataSource.workspaceId, workspaceId),
              eq(dataSource.agentId, agentId),
            ),
          ),
      ]);

      if (existingSources.length >= limits.maxSourcesPerAgent) {
        throw new HttpException(HttpStatusCode.BAD_REQUEST, {
          code: "knowledge.source_limit_reached",
          message: `Maximum ${limits.maxSourcesPerAgent} sources per agent for current plan`,
        });
      }

      await assertWorkspaceStorageQuota(workspaceId, sizeBytes);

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
      if (isEmbeddingLive()) {
        await assertWorkspaceSpendCap({
          workspaceId,
          agentId,
          channel: "knowledge_inline",
        });
      }

      const { limits } = await resolveWorkspaceEntitlements(workspaceId);
      const newBytes = Buffer.byteLength(body.content, "utf8");
      if (!body.sourceId) {
        await assertWorkspaceStorageQuota(workspaceId, newBytes);
      } else {
        const [existingMeta] = await db
          .select({ metadata: dataSource.metadata })
          .from(dataSource)
          .where(
            and(
              eq(dataSource.id, body.sourceId),
              eq(dataSource.workspaceId, workspaceId),
              eq(dataSource.agentId, agentId),
            ),
          )
          .limit(1);
        const prevBytes =
          typeof existingMeta?.metadata?.sizeBytes === "number"
            ? existingMeta.metadata.sizeBytes
            : 0;
        const deltaBytes = Math.max(0, newBytes - prevBytes);
        if (deltaBytes > 0) {
          await assertWorkspaceStorageQuota(workspaceId, deltaBytes);
        }
      }

      const { jobId, statusCode, outcome } = await ingestInlineKnowledgeSource({
        workspaceId,
        agentId,
        sourceId: body.sourceId,
        type: body.type,
        name: body.name,
        contentType: body.contentType,
        content: body.content,
        syncSchedule: body.syncSchedule,
        maxSourcesLimit: limits.maxSourcesPerAgent,
      });

      return c.json(
        {
          jobId,
          ...withPublicReason(outcome),
        },
        outcome.status === "ready" ? statusCode : 422,
      );
    },
  )
  .post(
    "/crawl",
    (c, next) =>
      enforceOrganizationPermission({
        organizationId: c.req.param("id"),
        permissions: { knowledge: ["create"] },
      })(c, next),
    validate("json", crawlSourceInputSchema),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const userId = c.var.user.id;
      const body = c.req.valid("json");

      await assertAgentInWorkspace(workspaceId, agentId);
      if (isEmbeddingLive()) {
        await assertWorkspaceSpendCap({
          workspaceId,
          agentId,
          channel: "knowledge_crawl",
        });
      }

      const [{ limits }, existingSources] = await Promise.all([
        resolveWorkspaceEntitlements(workspaceId),
        db
          .select({ id: dataSource.id })
          .from(dataSource)
          .where(
            and(
              eq(dataSource.workspaceId, workspaceId),
              eq(dataSource.agentId, agentId),
            ),
          ),
      ]);

      if (existingSources.length >= limits.maxSourcesPerAgent) {
        throw new HttpException(HttpStatusCode.BAD_REQUEST, {
          code: "knowledge.source_limit_reached",
          message: `Maximum ${limits.maxSourcesPerAgent} sources per agent for current plan`,
        });
      }

      // Fail fast with 402 if workspace storage is already at/above quota before crawling
      await assertWorkspaceStorageQuota(workspaceId, 1);

      const effectiveMaxPages = Math.min(body.maxPages, limits.maxCrawlPages);

      const crawlResult = await crawlWebsite({
        seedUrl: body.url,
        maxDepth: body.maxDepth,
        maxPages: effectiveMaxPages,
      });

      if (crawlResult.pages.length === 0) {
        throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
          code: "knowledge.crawl_empty",
          message: "No crawlable text content extracted from target URL",
        });
      }

      const combinedMarkdown = crawlResult.pages
        .map(
          (page) =>
            `# ${page.title}\nSource: ${page.url}\n\n${page.textContent}`,
        )
        .join("\n\n---\n\n");

      await assertWorkspaceStorageQuota(
        workspaceId,
        Buffer.byteLength(combinedMarkdown, "utf8"),
      );

      const { sourceId, jobId, outcome } = await ingestInlineKnowledgeSource({
        workspaceId,
        agentId,
        type: "url",
        name: crawlResult.seedUrl.slice(0, 255),
        contentType: "text/markdown",
        content: combinedMarkdown,
        syncSchedule: body.syncSchedule,
        extraMetadata: {
          seedUrl: crawlResult.seedUrl,
          origin: crawlResult.origin,
          pagesCount: crawlResult.pages.length,
          maxDepth: body.maxDepth,
        },
        deleteOnFailure: true,
        maxSourcesLimit: limits.maxSourcesPerAgent,
      });

      if (outcome.status === "ready") {
        await recordAuditEvent({
          workspaceId,
          actorType: "user",
          actorId: userId,
          action: "knowledge.website_crawled",
          resourceType: "data_source",
          resourceId: sourceId,
          ...extractRequestAuditMeta(c),
          diff: {
            seedUrl: crawlResult.seedUrl,
            pagesCount: crawlResult.pages.length,
            totalChunks: outcome.totalChunks,
          },
        });
      }

      const firstPage = crawlResult.pages[0];
      return c.json(
        {
          jobId,
          pagesCount: crawlResult.pages.length,
          skippedCount: crawlResult.skippedCount,
          // The crawler falls back to the URL when a page has no <title>.
          siteTitle:
            firstPage && !/^https?:\/\//i.test(firstPage.title)
              ? firstPage.title.slice(0, 200)
              : null,
          ...withPublicReason(outcome),
        },
        outcome.status === "ready" ? 201 : 422,
      );
    },
  )
  .post(
    "/migrate-embeddings",
    (c, next) =>
      enforceOrganizationPermission({
        organizationId: c.req.param("id"),
        permissions: { knowledge: ["sync"] },
      })(c, next),
    validate("json", migrateEmbeddingsInputSchema),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const userId = c.var.user.id;
      const body = c.req.valid("json");

      await assertAgentInWorkspace(workspaceId, agentId);
      if (isEmbeddingLive()) {
        await assertWorkspaceSpendCap({
          workspaceId,
          agentId,
          channel: "knowledge_migrate",
        });
      }

      const migration = await migrateAgentEmbeddings({
        workspaceId,
        agentId,
        targetModel: body.targetModel,
        targetDimensions: body.targetDimensions,
        actorUserId: userId,
      });

      return c.json({ migration }, 200);
    },
  )
  .post(
    "/:sourceId/enqueue",
    (c, next) =>
      enforceOrganizationPermission({
        organizationId: c.req.param("id"),
        permissions: { knowledge: ["create"] },
      })(c, next),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const sourceId = c.req.param("sourceId") ?? "";
      const userId = c.var.user.id;

      await assertAgentInWorkspace(workspaceId, agentId);
      if (isEmbeddingLive()) {
        await assertWorkspaceSpendCap({
          workspaceId,
          agentId,
          channel: "knowledge_process",
        });
      }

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
            inArray(ingestionJob.status, ["queued", "processing"]),
          ),
        )
        .limit(1);

      if (source.status === "indexing" || activeJob) {
        throw new HttpException(HttpStatusCode.CONFLICT, {
          code: "knowledge.already_indexing",
          message: "Source already has an active ingestion job",
        });
      }

      const [queuedJob] = await db.transaction(async (tx) => {
        const rows = await tx
          .insert(ingestionJob)
          .values({
            workspaceId,
            sourceId: source.id,
            idempotencyKey: `${source.id}:${source.contentHash}:${Date.now()}`,
            status: "queued",
            attempts: 0,
          })
          .returning();

        await recordAuditEvent(
          {
            workspaceId,
            actorType: "user",
            actorId: userId,
            action: "knowledge.job_enqueued",
            resourceType: "data_source",
            resourceId: source.id,
            ...extractRequestAuditMeta(c),
            diff: { jobId: rows[0]?.id },
          },
          tx,
        );

        return rows;
      });

      return c.json(
        {
          jobId: queuedJob?.id,
          sourceId: source.id,
          status: "queued" as const,
        },
        202,
      );
    },
  )
  .patch(
    "/:sourceId/schedule",
    (c, next) =>
      enforceOrganizationPermission({
        organizationId: c.req.param("id"),
        permissions: { knowledge: ["sync"] },
      })(c, next),
    validate("json", updateScheduleInputSchema),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const sourceId = c.req.param("sourceId") ?? "";
      const userId = c.var.user.id;
      const body = c.req.valid("json");

      await assertAgentInWorkspace(workspaceId, agentId);

      const [existing] = await db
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

      if (!existing) {
        throw new HttpException(HttpStatusCode.NOT_FOUND, {
          code: "error.not_found",
          message: "Source not found",
        });
      }

      const [updated] = await db.transaction(async (tx) => {
        const rows = await tx
          .update(dataSource)
          .set({ syncSchedule: body.syncSchedule })
          .where(eq(dataSource.id, existing.id))
          .returning();

        await recordAuditEvent(
          {
            workspaceId,
            actorType: "user",
            actorId: userId,
            action: "knowledge.schedule_updated",
            resourceType: "data_source",
            resourceId: existing.id,
            ...extractRequestAuditMeta(c),
            diff: { syncSchedule: body.syncSchedule },
          },
          tx,
        );

        return rows;
      });

      return c.json({ source: updated });
    },
  )
  .post(
    "/:sourceId/resync",
    (c, next) =>
      enforceOrganizationPermission({
        organizationId: c.req.param("id"),
        permissions: { knowledge: ["sync"] },
      })(c, next),
    validate("json", resyncSourceInputSchema),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const sourceId = c.req.param("sourceId") ?? "";
      const userId = c.var.user.id;
      const body = c.req.valid("json");

      await assertAgentInWorkspace(workspaceId, agentId);
      if (isEmbeddingLive() && !body.purged) {
        await assertWorkspaceSpendCap({
          workspaceId,
          agentId,
          channel: "knowledge_resync",
        });
      }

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
            inArray(ingestionJob.status, ["queued", "processing"]),
          ),
        )
        .limit(1);

      if (source.status === "indexing" || activeJob) {
        throw new HttpException(HttpStatusCode.CONFLICT, {
          code: "knowledge.already_indexing",
          message: "Source is already indexing",
        });
      }

      if (body.purged) {
        await db.transaction(async (tx) => {
          await tx
            .delete(documentChunk)
            .where(
              and(
                eq(documentChunk.workspaceId, workspaceId),
                eq(documentChunk.sourceId, source.id),
              ),
            );

          await tx
            .update(dataSource)
            .set({
              status: "ready",
              totalChunks: 0,
              totalTokens: 0,
              contentHash: `purged:${Date.now()}`,
              lastSyncedAt: new Date(),
            })
            .where(eq(dataSource.id, source.id));

          await recordAuditEvent(
            {
              workspaceId,
              actorType: "user",
              actorId: userId,
              action: "knowledge.source_purged",
              resourceType: "data_source",
              resourceId: source.id,
              ...extractRequestAuditMeta(c),
            },
            tx,
          );
        });

        return c.json({
          sourceId: source.id,
          status: "ready" as const,
          purged: true,
          totalChunks: 0,
        });
      }

      if (body.content) {
        if (
          source.type === "file" &&
          (source.metadata?.contentType === "application/pdf" ||
            source.name.toLowerCase().endsWith(".pdf"))
        ) {
          throw new HttpException(HttpStatusCode.BAD_REQUEST, {
            code: "knowledge.invalid_inline_resync",
            message:
              "Binary PDF sources cannot be resynced with inline text content",
          });
        }

        const contentBuffer = Buffer.from(body.content, "utf8");
        const incomingHash = createHash("sha256")
          .update(contentBuffer)
          .digest("hex");

        if (incomingHash === source.contentHash && source.status === "ready") {
          await db
            .update(dataSource)
            .set({ lastSyncedAt: new Date() })
            .where(eq(dataSource.id, source.id));

          return c.json({
            sourceId: source.id,
            status: "ready" as const,
            unchanged: true,
            totalChunks: source.totalChunks,
          });
        }

        const prevBytes =
          typeof source.metadata?.sizeBytes === "number"
            ? source.metadata.sizeBytes
            : 0;
        const deltaBytes = Math.max(0, contentBuffer.byteLength - prevBytes);
        if (deltaBytes > 0) {
          await assertWorkspaceStorageQuota(workspaceId, deltaBytes);
        }

        const [job] = await db
          .insert(ingestionJob)
          .values({
            workspaceId,
            sourceId: source.id,
            idempotencyKey: `${source.id}:${incomingHash}:${Date.now()}`,
            status: "processing",
            attempts: 1,
            startedAt: new Date(),
          })
          .returning();

        const resolvedContentType =
          typeof source.metadata?.contentType === "string" &&
          source.metadata.contentType.length > 0
            ? source.metadata.contentType
            : source.type === "qa"
              ? "application/x-qa+json"
              : "text/plain";

        const outcome = await processSourceIngestion({
          workspaceId,
          sourceId: source.id,
          jobId: job?.id,
          fileBuffer: contentBuffer,
          retryOnFailure: false,
          overrideMeta: {
            name: source.name,
            type: source.type,
            contentType: resolvedContentType,
            sizeBytes: contentBuffer.byteLength,
          },
        });

        return c.json(
          {
            jobId: job?.id,
            unchanged: false,
            ...withPublicReason(outcome),
          },
          outcome.status === "ready" ? 200 : 422,
        );
      }

      if (!source.storagePath) {
        throw new HttpException(HttpStatusCode.BAD_REQUEST, {
          code: "knowledge.resync_content_required",
          message: "Content or storage path is required to resync",
        });
      }

      const [job] = await db
        .insert(ingestionJob)
        .values({
          workspaceId,
          sourceId: source.id,
          idempotencyKey: `${source.id}:${source.contentHash}:${Date.now()}`,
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
          unchanged: outcome.deduplicated,
          ...withPublicReason(outcome),
        },
        outcome.status === "ready" ? 200 : 422,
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
      if (isEmbeddingLive()) {
        await assertWorkspaceSpendCap({
          workspaceId,
          agentId,
          channel: "knowledge_process",
        });
      }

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
            inArray(ingestionJob.status, ["queued", "processing"]),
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
          ...withPublicReason(outcome),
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
            inArray(ingestionJob.status, ["queued", "processing"]),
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
