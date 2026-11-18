import * as z from "zod";

import { and, asc, eq, ne, sql } from "@workspace/db";
import { dataSource, documentChunk, ingestionJob } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { logger } from "@workspace/shared/logger";
import { getSignedUrl } from "@workspace/storage/server";

import { assertWorkspaceId } from "../core/contracts";
import { createDefaultEmbeddingProvider } from "./embeddings";
import { createUnpdfDocumentParser } from "./parser";

import type {
  IDocumentParser,
  IEmbeddingProvider,
  IVectorStore,
} from "../core/contracts";

const MAX_ATTEMPTS = 3;

const claimedJobRowSchema = z.object({
  id: z.string(),
  workspace_id: z.string(),
  source_id: z.string(),
  attempts: z.number(),
});

export interface IndexerDependencies {
  parser?: IDocumentParser;
  embedder?: IEmbeddingProvider;
  vectorStore?: IVectorStore;
}

export interface IngestionOutcome {
  sourceId: string;
  status: "ready" | "failed";
  deduplicated: boolean;
  totalChunks: number;
  totalTokens: number;
  errorMessage?: string;
}

export async function processSourceIngestion(
  input: {
    workspaceId: string;
    sourceId: string;
    jobId?: string;
    fileBuffer?: Buffer;
    retryOnFailure?: boolean;
  },
  deps: IndexerDependencies = {},
): Promise<IngestionOutcome> {
  const workspaceId = assertWorkspaceId(input.workspaceId);
  const parser = deps.parser ?? createUnpdfDocumentParser();
  const embedder = deps.embedder ?? createDefaultEmbeddingProvider();
  const retryOnFailure = input.retryOnFailure ?? false;

  const [source] = await db
    .select()
    .from(dataSource)
    .where(
      and(
        eq(dataSource.id, input.sourceId),
        eq(dataSource.workspaceId, workspaceId),
      ),
    )
    .limit(1);

  if (!source) {
    throw new Error(`Data source not found: ${input.sourceId}`);
  }

  const expectedDims = embedder.getDimensions();
  if (source.embeddingDimensions !== expectedDims) {
    const errMsg = `Embedding dimension mismatch: expected ${source.embeddingDimensions}, got ${expectedDims}`;
    await markFailed(source.id, input.jobId, errMsg, retryOnFailure);
    return {
      sourceId: source.id,
      status: "failed",
      deduplicated: false,
      totalChunks: 0,
      totalTokens: 0,
      errorMessage: errMsg,
    };
  }

  await db
    .update(dataSource)
    .set({ status: "indexing" })
    .where(eq(dataSource.id, source.id));

  try {
    let storageUrl: string | undefined;
    if (!input.fileBuffer) {
      if (!source.storagePath) {
        throw new Error("Source has neither fileBuffer nor storagePath");
      }
      const signed = await getSignedUrl({ path: source.storagePath });
      storageUrl = signed.url;
    }

    const parsed = await parser.parse({
      workspaceId,
      sourceId: source.id,
      fileBuffer: input.fileBuffer,
      storageUrl,
      contentType: source.type === "file" ? "application/pdf" : "text/plain",
      filename: source.name,
    });

    const [duplicate] = await db
      .select()
      .from(dataSource)
      .where(
        and(
          eq(dataSource.workspaceId, workspaceId),
          eq(dataSource.agentId, source.agentId),
          eq(dataSource.contentHash, parsed.contentHash),
          eq(dataSource.status, "ready"),
          ne(dataSource.id, source.id),
        ),
      )
      .limit(1);

    if (duplicate) {
      const clonedCount = await db.transaction(async (tx) => {
        const existingChunks = await tx
          .select()
          .from(documentChunk)
          .where(
            and(
              eq(documentChunk.workspaceId, workspaceId),
              eq(documentChunk.sourceId, duplicate.id),
            ),
          )
          .orderBy(asc(documentChunk.chunkIndex));

        await tx
          .delete(documentChunk)
          .where(
            and(
              eq(documentChunk.workspaceId, workspaceId),
              eq(documentChunk.sourceId, source.id),
            ),
          );

        if (existingChunks.length > 0) {
          await tx.insert(documentChunk).values(
            existingChunks.map((chunk) => ({
              sourceId: source.id,
              workspaceId,
              agentId: source.agentId,
              chunkIndex: chunk.chunkIndex,
              content: chunk.content,
              tokenCount: chunk.tokenCount,
              pageNumber: chunk.pageNumber,
              heading: chunk.heading,
              embedding: chunk.embedding,
            })),
          );
        }

        await tx
          .update(dataSource)
          .set({
            status: "ready",
            contentHash: parsed.contentHash,
            embeddingModel: duplicate.embeddingModel,
            embeddingDimensions: duplicate.embeddingDimensions,
            totalChunks: existingChunks.length,
            totalTokens: duplicate.totalTokens,
            lastSyncedAt: new Date(),
          })
          .where(eq(dataSource.id, source.id));

        if (input.jobId) {
          await tx
            .update(ingestionJob)
            .set({ status: "completed", completedAt: new Date() })
            .where(eq(ingestionJob.id, input.jobId));
        }

        return existingChunks.length;
      });

      logger.info(
        {
          workspaceId,
          sourceId: source.id,
          duplicateOf: duplicate.id,
          clonedChunks: clonedCount,
        },
        "Reused existing embeddings for duplicate content ingestion",
      );

      return {
        sourceId: source.id,
        status: "ready",
        deduplicated: true,
        totalChunks: clonedCount,
        totalTokens: duplicate.totalTokens,
      };
    }

    if (parsed.chunks.length === 0) {
      throw new Error("No extractable text found in document");
    }

    const embeddingOutput = await embedder.generateEmbeddings({
      workspaceId,
      texts: parsed.chunks.map((c) => c.content),
    });

    const chunkRows = parsed.chunks.map((chunk, idx) => ({
      sourceId: source.id,
      workspaceId,
      agentId: source.agentId,
      chunkIndex: idx,
      content: chunk.content,
      tokenCount:
        embeddingOutput.embeddings[idx]?.tokenCount ??
        Math.ceil(chunk.content.length / 4),
      pageNumber: chunk.pageNumber ?? null,
      heading: chunk.heading ?? null,
      embedding: embeddingOutput.embeddings[idx]?.embedding ?? [],
    }));

    // Re-index rule: replace previous chunks atomically only after new embeddings succeed.
    const inserted = await db.transaction(async (tx) => {
      await tx
        .delete(documentChunk)
        .where(
          and(
            eq(documentChunk.workspaceId, workspaceId),
            eq(documentChunk.sourceId, source.id),
          ),
        );

      const created = await tx
        .insert(documentChunk)
        .values(chunkRows)
        .returning({ id: documentChunk.id });

      await tx
        .update(dataSource)
        .set({
          status: "ready",
          contentHash: parsed.contentHash,
          embeddingModel: embeddingOutput.model,
          embeddingDimensions: expectedDims,
          totalChunks: created.length,
          totalTokens: embeddingOutput.totalTokens,
          lastSyncedAt: new Date(),
        })
        .where(eq(dataSource.id, source.id));

      if (input.jobId) {
        await tx
          .update(ingestionJob)
          .set({ status: "completed", completedAt: new Date() })
          .where(eq(ingestionJob.id, input.jobId));
      }

      return created;
    });

    logger.info(
      {
        workspaceId,
        sourceId: source.id,
        totalChunks: inserted.length,
        durationMs: parsed.executionDurationMs,
      },
      "Source ingestion completed",
    );

    return {
      sourceId: source.id,
      status: "ready",
      deduplicated: false,
      totalChunks: inserted.length,
      totalTokens: embeddingOutput.totalTokens,
    };
  } catch (error) {
    const errMsg =
      error instanceof Error ? error.message : "Source ingestion failed";
    await markFailed(source.id, input.jobId, errMsg, retryOnFailure);
    return {
      sourceId: source.id,
      status: "failed",
      deduplicated: false,
      totalChunks: 0,
      totalTokens: 0,
      errorMessage: errMsg,
    };
  }
}

async function markFailed(
  sourceId: string,
  jobId: string | undefined,
  errorMessage: string,
  retryOnFailure = false,
) {
  if (jobId) {
    const [job] = await db
      .select({ attempts: ingestionJob.attempts })
      .from(ingestionJob)
      .where(eq(ingestionJob.id, jobId))
      .limit(1);

    const canRetry =
      retryOnFailure && job !== undefined && job.attempts < MAX_ATTEMPTS;

    await db
      .update(ingestionJob)
      .set({
        status: canRetry ? "queued" : "failed",
        errorMessage,
        completedAt: canRetry ? null : new Date(),
      })
      .where(eq(ingestionJob.id, jobId));

    await db
      .update(dataSource)
      .set({ status: canRetry ? "pending" : "failed" })
      .where(eq(dataSource.id, sourceId));
    return;
  }

  await db
    .update(dataSource)
    .set({ status: "failed" })
    .where(eq(dataSource.id, sourceId));
}

export async function claimAndProcessNextJob(
  deps: IndexerDependencies = {},
): Promise<IngestionOutcome | null> {
  const claimed = await db.transaction(async (tx) => {
    const rawRows = await tx.execute(sql`
      SELECT id, workspace_id, source_id, attempts
      FROM ingestion_job
      WHERE status = 'queued' AND attempts < ${MAX_ATTEMPTS}
      ORDER BY created_at ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    `);

    const rows = z.array(claimedJobRowSchema).parse(rawRows);
    const job = rows[0];
    if (!job) return null;

    await tx
      .update(ingestionJob)
      .set({
        status: "processing",
        attempts: job.attempts + 1,
        startedAt: new Date(),
      })
      .where(eq(ingestionJob.id, job.id));

    return job;
  });

  if (!claimed) return null;

  return processSourceIngestion(
    {
      workspaceId: claimed.workspace_id,
      sourceId: claimed.source_id,
      jobId: claimed.id,
      retryOnFailure: true,
    },
    deps,
  );
}
