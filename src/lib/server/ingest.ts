import "server-only";
import { db } from "@/lib/db";
import { emitAnalyticsEvent } from "./analytics-events";
import { chunkText, buildEmbedding, hashContent, EMBEDDING_MODEL, invalidateRagCache } from "./rag";

export interface IngestResult {
  charCount: number;
  chunkCount: number;
  language: "ar" | "en" | "mixed";
}

function detectLang(text: string): "ar" | "en" | "mixed" {
  const ar = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const en = (text.match(/[A-Za-z]/g) ?? []).length;
  if (ar > 20 && en > 50) return "mixed";
  return ar > en ? "ar" : "en";
}

/** Synchronous ingestion pipeline: extract → chunk → embed → index (sandbox scale). */
export async function ingestSource(sourceId: string, rawText: string, meta: { sizeBytes?: number } = {}): Promise<IngestResult> {
  const source = await db.knowledgeSource.findUnique({ where: { id: sourceId } });
  if (!source) throw new Error("source not found");
  await db.knowledgeSource.update({ where: { id: sourceId }, data: { status: "PROCESSING" } });

  try {
    const text = rawText.replace(/\u0000/g, "").trim();
    if (!text || text.length < 10) throw new Error("NO_TEXT");
    if (text.length > 400_000) throw new Error("TOO_LARGE");

    const pieces = chunkText(text);
    if (pieces.length === 0) throw new Error("NO_TEXT");

    // Build every chunk payload BEFORE touching the existing index — a failure
    // here (embedding, hashing, allocation) must leave the previous READY
    // chunks intact: TEXT/FAQ sources store no raw text, so reprocess could
    // never recover them after a half-failed re-ingest.
    const rows = pieces.map((content, idx) => {
      const { vector, terms } = buildEmbedding(content);
      return {
        sourceId,
        orgId: source.orgId,
        agentId: source.agentId,
        idx,
        content,
        embedding: JSON.stringify(vector),
        embeddingModel: EMBEDDING_MODEL,
        terms,
        hash: hashContent(content),
      };
    });

    // Idempotent re-processing: swap the old index for the new one atomically.
    await db.$transaction([
      db.knowledgeChunk.deleteMany({ where: { sourceId } }),
      db.knowledgeChunk.createMany({ data: rows }),
    ]);

    const language = detectLang(text);
    await db.knowledgeSource.update({
      where: { id: sourceId },
      data: {
        status: "READY",
        error: null,
        charCount: text.length,
        sizeBytes: meta.sizeBytes ?? Buffer.byteLength(text),
        language,
        lastProcessedAt: new Date(),
      },
    });
    invalidateRagCache(source.orgId); // PERF-1: chunk rows were swapped
    return { charCount: text.length, chunkCount: pieces.length, language };
  } catch (e) {
    const code = e instanceof Error ? e.message : "UNKNOWN";
    const messages: Record<string, string> = {
      NO_TEXT: "لم نتمكن من استخراج نص قابل للقراءة من هذا المصدر. جرّب ملفًا نصيًا أو الصق المحتوى يدويًا.",
      TOO_LARGE: "حجم المحتوى يتجاوز الحد المسموح (400 ألف حرف). قسّم الملف أو أزل الأجزاء غير المهمة.",
    };
    await db.knowledgeSource.update({
      where: { id: sourceId },
      data: { status: "FAILED", error: messages[code] ?? "فشل المعالجة — أعد المحاولة أو أضف المصدر بصيغة أخرى." },
    });
    // Funnel event (ISSUE-110 phase 7): knowledge-processing failure is its own
    // funnel signal (source_processing_failed) — onboarding drop-off here is
    // the top product-reliability metric. Best-effort, never masks the throw.
    await emitAnalyticsEvent({ orgId: source.orgId, agentId: source.agentId, eventType: "source_processing_failed", entityRef: sourceId, metadata: { code } });
    throw e;
  }
}

/**
 * Re-embed one source's chunks from their stored content — no raw text needed
 * (TEXT/FAQ sources never store it). Used by reindexOrgStale when the
 * retrieval engine version changed; chunk boundaries are preserved, only the
 * vector payload is rebuilt.
 *
 * DB-3 (audit): the per-chunk `for…await update` loop was O(N) round-trips AND
 * non-atomic — a mid-loop failure left the source half-migrated (some chunks
 * on the new engine version, some on the old) while retrieve() filters by
 * embeddingModel, silently serving a partial index. Same atomic swap as
 * ingestSource: build every row up front (preserving idx order, content,
 * stored hash — only embedding/terms/embeddingModel are recomputed), then
 * transactional deleteMany + createMany. Chunk ids change, which is safe:
 * nothing references chunk ids durably (citations carry sourceId+idx).
 */
export async function reindexSourceEmbeddings(sourceId: string): Promise<number> {
  const chunks = await db.knowledgeChunk.findMany({
    where: { sourceId },
    select: { idx: true, content: true, hash: true, orgId: true, agentId: true },
    orderBy: { idx: "asc" },
  });
  if (chunks.length === 0) return 0;

  const rows = chunks.map((c) => {
    const { vector, terms } = buildEmbedding(c.content);
    return {
      sourceId,
      orgId: c.orgId,
      agentId: c.agentId,
      idx: c.idx,
      content: c.content,
      embedding: JSON.stringify(vector),
      embeddingModel: EMBEDDING_MODEL,
      terms,
      hash: c.hash,
    };
  });

  await db.$transaction([
    db.knowledgeChunk.deleteMany({ where: { sourceId } }),
    db.knowledgeChunk.createMany({ data: rows }),
  ]);
  invalidateRagCache(chunks[0].orgId); // PERF-1: chunk rows were swapped
  return chunks.length;
}

/**
 * Re-embed every source in an org whose chunks carry an outdated
 * embeddingModel stamp. Called by POST /api/knowledge/reindex after a
 * retrieval-engine upgrade (EMBEDDING_MODEL bump in rag.ts).
 */
export async function reindexOrgStale(orgId: string): Promise<{ sources: number; chunks: number }> {
  const stale = await db.knowledgeChunk.groupBy({
    by: ["sourceId"],
    where: { orgId, embeddingModel: { not: EMBEDDING_MODEL } },
  });
  let chunks = 0;
  for (const s of stale) {
    chunks += await reindexSourceEmbeddings(s.sourceId);
  }
  return { sources: stale.length, chunks };
}

// ISSUE-087 mechanical split: the SSRF fetch-guard, page fetcher and site
// crawler moved to dedicated modules — these re-exports keep every import
// site compiling unchanged.
export { assertSafeWebhookUrl, guardedPublicFetch } from "./fetch-guard";
export { fetchPublicPage } from "./page-fetch";
export { crawlSite } from "./crawler";
