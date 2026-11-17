import { and, eq, inArray, sql } from "@workspace/db";
import { dataSource, documentChunk } from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { assertWorkspaceId, vectorSearchQuerySchema } from "../core/contracts";

import type {
  IVectorStore,
  VectorPoint,
  VectorSearchQuery,
  VectorSearchResult,
} from "../core/contracts";

interface RawHybridRow {
  chunk_id: string;
  source_id: string;
  source_name: string;
  content: string;
  page_number: number | null;
  heading: string | null;
  dense_score: number;
  rrf_score: number;
}

export class PgVectorStoreAdapter implements IVectorStore {
  async upsert(workspaceId: string, points: VectorPoint[]): Promise<void> {
    assertWorkspaceId(workspaceId);
    if (points.length === 0) return;

    for (const point of points) {
      if (point.payload.workspaceId !== workspaceId) {
        throw new Error("Cross-workspace vector upsert blocked");
      }
      await db
        .update(documentChunk)
        .set({ embedding: point.vector })
        .where(
          and(
            eq(documentChunk.id, point.payload.chunkId),
            eq(documentChunk.workspaceId, workspaceId),
          ),
        );
    }
  }

  async search(query: VectorSearchQuery): Promise<VectorSearchResult[]> {
    assertWorkspaceId(query.workspaceId);
    const parsed = vectorSearchQuerySchema.parse(query);
    const vectorLiteral = `[${parsed.denseVector.join(",")}]`;
    const candidateLimit = Math.max(parsed.limit * 4, 20);
    const trimmedText = parsed.queryText?.trim() ?? "";

    const sourceFilter =
      parsed.sourceIds && parsed.sourceIds.length > 0
        ? sql`AND dc.source_id IN (${sql.join(
            parsed.sourceIds.map((id) => sql`${id}`),
            sql`, `,
          )})`
        : sql``;

    const ftsCte = trimmedText
      ? sql`,
      fts_candidates AS (
        SELECT
          dc.id,
          ROW_NUMBER() OVER (ORDER BY ts_rank_cd(dc.fts, plainto_tsquery('english', ${trimmedText})) DESC) AS fts_rank
        FROM document_chunk dc
        INNER JOIN data_source ds ON ds.id = dc.source_id
        WHERE dc.workspace_id = ${parsed.workspaceId}
          AND dc.agent_id = ${parsed.agentId}
          AND ds.status = 'ready'
          AND dc.fts @@ plainto_tsquery('english', ${trimmedText})
          ${sourceFilter}
        LIMIT ${candidateLimit}
      )`
      : sql`,
      fts_candidates AS (
        SELECT NULL::text AS id, 0::bigint AS fts_rank WHERE false
      )`;

    const rows = (await db.execute(sql`
      WITH dense_candidates AS (
        SELECT
          dc.id,
          dc.source_id,
          ds.name AS source_name,
          dc.content,
          dc.page_number,
          dc.heading,
          (1 - (dc.embedding <=> ${vectorLiteral}::vector))::float8 AS dense_score,
          ROW_NUMBER() OVER (ORDER BY dc.embedding <=> ${vectorLiteral}::vector ASC) AS dense_rank
        FROM document_chunk dc
        INNER JOIN data_source ds ON ds.id = dc.source_id
        WHERE dc.workspace_id = ${parsed.workspaceId}
          AND dc.agent_id = ${parsed.agentId}
          AND ds.status = 'ready'
          ${sourceFilter}
        ORDER BY dc.embedding <=> ${vectorLiteral}::vector ASC
        LIMIT ${candidateLimit}
      )
      ${ftsCte}
      SELECT
        d.id AS chunk_id,
        d.source_id,
        d.source_name,
        d.content,
        d.page_number,
        d.heading,
        d.dense_score,
        (
          COALESCE(1.0 / (60.0 + d.dense_rank), 0.0) +
          COALESCE(1.0 / (60.0 + f.fts_rank), 0.0)
        )::float8 AS rrf_score
      FROM dense_candidates d
      LEFT JOIN fts_candidates f ON f.id = d.id
      WHERE d.dense_score >= ${parsed.scoreThreshold}
      ORDER BY rrf_score DESC, d.dense_score DESC
      LIMIT ${parsed.limit}
    `)) as unknown as RawHybridRow[];

    return rows.map((row) => ({
      chunkId: row.chunk_id,
      score: row.rrf_score,
      denseScore: row.dense_score,
      content: row.content,
      pageNumber: row.page_number ?? undefined,
      heading: row.heading ?? undefined,
      sourceId: row.source_id,
      sourceName: row.source_name,
    }));
  }

  async deleteBySource(workspaceId: string, sourceId: string): Promise<void> {
    assertWorkspaceId(workspaceId);
    await db
      .delete(documentChunk)
      .where(
        and(
          eq(documentChunk.workspaceId, workspaceId),
          eq(documentChunk.sourceId, sourceId),
        ),
      );
  }

  async deleteByWorkspace(workspaceId: string): Promise<void> {
    assertWorkspaceId(workspaceId);
    await db
      .delete(documentChunk)
      .where(eq(documentChunk.workspaceId, workspaceId));
  }

  async deleteSourceRecord(
    workspaceId: string,
    sourceId: string,
  ): Promise<void> {
    assertWorkspaceId(workspaceId);
    await db
      .delete(dataSource)
      .where(
        and(
          eq(dataSource.workspaceId, workspaceId),
          eq(dataSource.id, sourceId),
        ),
      );
  }

  async deleteChunksByIds(
    workspaceId: string,
    chunkIds: string[],
  ): Promise<void> {
    assertWorkspaceId(workspaceId);
    if (chunkIds.length === 0) return;
    await db
      .delete(documentChunk)
      .where(
        and(
          eq(documentChunk.workspaceId, workspaceId),
          inArray(documentChunk.id, chunkIds),
        ),
      );
  }
}
