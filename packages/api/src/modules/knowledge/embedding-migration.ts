import { and, asc, eq, inArray, sql } from "@workspace/db";
import { aiCostEvent, dataSource, documentChunk } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import {
  aiConfig,
  isEmbeddingLive,
  OFFLINE_EMBEDDING_MODEL,
  resolveSourceEmbeddingModel,
} from "../ai/provider";
import { recordAuditEvent } from "../audit/service";
import {
  calculateEmbeddingCostUsd,
  isMeteredEmbedding,
} from "../chat/model-gateway";
import { assertWorkspaceId } from "../core/contracts";
import { createDefaultEmbeddingProvider } from "./embeddings";
import { DEFAULT_VECTOR_DIMENSIONS } from "./vector-store";

import type { IEmbeddingProvider } from "../core/contracts";

const EMBEDDING_BATCH_SIZE = 100;
const DB_UPDATE_BATCH_SIZE = 200;

export const SUPPORTED_EMBEDDING_MODELS = new Set([
  "text-embedding-3-small",
  "text-embedding-3-large",
  "text-embedding-ada-002",
  OFFLINE_EMBEDDING_MODEL,
]);

export interface EmbeddingMigrationOutcome {
  migratedSources: number;
  migratedChunks: number;
  targetModel: string;
  targetDimensions: number;
  durationMs: number;
}

export async function migrateAgentEmbeddings(
  input: {
    workspaceId: string;
    agentId: string;
    targetModel: string;
    targetDimensions: number;
    actorUserId?: string;
  },
  deps: { embedder?: IEmbeddingProvider } = {},
): Promise<EmbeddingMigrationOutcome> {
  const start = Date.now();
  const workspaceId = assertWorkspaceId(input.workspaceId);

  if (
    !SUPPORTED_EMBEDDING_MODELS.has(input.targetModel) &&
    input.targetModel !== aiConfig.embeddingModel
  ) {
    throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
      code: "knowledge.unsupported_embedding_model",
      message: `Unsupported embedding model "${input.targetModel}"`,
    });
  }

  // Retrieval queries with resolveSourceEmbeddingModel; a target it would
  // not honour (any OpenAI name on a compatible endpoint, for example) would
  // store vectors from one model and query them with another.
  if (
    isEmbeddingLive() &&
    resolveSourceEmbeddingModel(input.targetModel) !== input.targetModel
  ) {
    throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
      code: "knowledge.unsupported_embedding_model",
      message: `Embedding model "${input.targetModel}" is not served by the configured provider`,
    });
  }

  // Offline vectors are lexical: labelling them with a live model name
  // would make live retrieval query them with another embedding space.
  if (!isEmbeddingLive() && input.targetModel !== OFFLINE_EMBEDDING_MODEL) {
    throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
      code: "knowledge.unsupported_embedding_model",
      message: `Offline embeddings can only be stored as "${OFFLINE_EMBEDDING_MODEL}", not "${input.targetModel}"`,
    });
  }

  const embedder = deps.embedder ?? createDefaultEmbeddingProvider();

  if (
    input.targetDimensions !== DEFAULT_VECTOR_DIMENSIONS ||
    embedder.getDimensions() !== input.targetDimensions
  ) {
    throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
      code: "knowledge.embedding_dimension_mismatch",
      message: `Embedding dimension mismatch: pgvector column expects ${DEFAULT_VECTOR_DIMENSIONS}, got target=${input.targetDimensions} / provider=${embedder.getDimensions()}`,
    });
  }

  const readySources = await db
    .select({ id: dataSource.id, updatedAt: dataSource.updatedAt })
    .from(dataSource)
    .where(
      and(
        eq(dataSource.workspaceId, workspaceId),
        eq(dataSource.agentId, input.agentId),
        eq(dataSource.status, "ready"),
      ),
    );

  const sourceIds = readySources.map((s) => s.id);
  const snapshotUpdatedAt = new Map(
    readySources.map((s) => [s.id, s.updatedAt.getTime()]),
  );

  const chunks =
    sourceIds.length > 0
      ? await db
          .select({
            id: documentChunk.id,
            content: documentChunk.content,
          })
          .from(documentChunk)
          .where(
            and(
              eq(documentChunk.workspaceId, workspaceId),
              eq(documentChunk.agentId, input.agentId),
              inArray(documentChunk.sourceId, sourceIds),
            ),
          )
          .orderBy(asc(documentChunk.sourceId), asc(documentChunk.chunkIndex))
      : [];

  const stagedUpdates: Array<{ id: string; vectorLiteral: string }> = [];
  let totalTokensUsed = 0;

  for (let offset = 0; offset < chunks.length; offset += EMBEDDING_BATCH_SIZE) {
    const batch = chunks.slice(offset, offset + EMBEDDING_BATCH_SIZE);
    const embedResult = await embedder.generateEmbeddings({
      workspaceId,
      texts: batch.map((c) => c.content),
      model: input.targetModel,
      dimensions: input.targetDimensions,
    });
    totalTokensUsed += embedResult.totalTokens;

    if (embedResult.model !== input.targetModel) {
      throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
        code: "knowledge.embedding_model_mismatch",
        message: `Expected embeddings from "${input.targetModel}", got "${embedResult.model}"`,
      });
    }

    if (embedResult.embeddings.length !== batch.length) {
      throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
        code: "knowledge.embedding_dimension_mismatch",
        message: "Embedding count mismatch during migration",
      });
    }

    for (let i = 0; i < batch.length; i++) {
      const chunkRow = batch[i];
      const vec = embedResult.embeddings[i]?.embedding ?? [];
      if (vec.length !== input.targetDimensions) {
        throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
          code: "knowledge.embedding_dimension_mismatch",
          message: `Embedding dimension mismatch: expected ${input.targetDimensions}, got ${vec.length}`,
        });
      }
      if (chunkRow) {
        stagedUpdates.push({
          id: chunkRow.id,
          vectorLiteral: `[${vec.join(",")}]`,
        });
      }
    }
  }

  await db.transaction(async (tx) => {
    if (sourceIds.length > 0) {
      const currentSources = await tx
        .select({
          id: dataSource.id,
          status: dataSource.status,
          updatedAt: dataSource.updatedAt,
        })
        .from(dataSource)
        .where(
          and(
            eq(dataSource.workspaceId, workspaceId),
            inArray(dataSource.id, sourceIds),
          ),
        );

      const modifiedDuringStage =
        currentSources.length !== sourceIds.length ||
        currentSources.some(
          (src) =>
            src.status !== "ready" ||
            src.updatedAt.getTime() !== snapshotUpdatedAt.get(src.id),
        );

      if (modifiedDuringStage) {
        throw new HttpException(HttpStatusCode.CONFLICT, {
          code: "knowledge.concurrent_modification",
          message:
            "One or more sources were modified during embedding migration; retry when ingestion is idle",
        });
      }
    }

    for (
      let offset = 0;
      offset < stagedUpdates.length;
      offset += DB_UPDATE_BATCH_SIZE
    ) {
      const batch = stagedUpdates.slice(offset, offset + DB_UPDATE_BATCH_SIZE);
      const valueTuples = batch.map(
        (item) => sql`(${item.id}::text, ${item.vectorLiteral}::vector)`,
      );

      await tx.execute(sql`
        UPDATE document_chunk AS dc
        SET embedding = v.emb
        FROM (VALUES ${sql.join(valueTuples, sql`, `)}) AS v(id, emb)
        WHERE dc.id = v.id AND dc.workspace_id = ${workspaceId}
      `);
    }

    if (sourceIds.length > 0) {
      await tx
        .update(dataSource)
        .set({
          embeddingModel: input.targetModel,
          embeddingDimensions: input.targetDimensions,
          lastSyncedAt: new Date(),
        })
        .where(
          and(
            eq(dataSource.workspaceId, workspaceId),
            eq(dataSource.agentId, input.agentId),
            inArray(dataSource.id, sourceIds),
          ),
        );
    }

    const migrationCostUsd = calculateEmbeddingCostUsd(
      input.targetModel,
      totalTokensUsed,
    );
    if (isMeteredEmbedding(input.targetModel, totalTokensUsed)) {
      await tx.insert(aiCostEvent).values({
        workspaceId,
        agentId: input.agentId,
        model: input.targetModel,
        promptTokens: totalTokensUsed,
        completionTokens: 0,
        estimatedCostUsd: migrationCostUsd.toFixed(6),
      });
    }

    await recordAuditEvent(
      {
        workspaceId,
        actorType: input.actorUserId ? "user" : "system",
        actorId: input.actorUserId ?? null,
        action: "knowledge.embeddings_migrated",
        resourceType: "agent",
        resourceId: input.agentId,
        diff: {
          targetModel: input.targetModel,
          targetDimensions: input.targetDimensions,
          migratedSources: sourceIds.length,
          migratedChunks: stagedUpdates.length,
        },
      },
      tx,
    );
  });

  return {
    migratedSources: sourceIds.length,
    migratedChunks: stagedUpdates.length,
    targetModel: input.targetModel,
    targetDimensions: input.targetDimensions,
    durationMs: Date.now() - start,
  };
}
