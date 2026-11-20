import "server-only";
import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import type { Citation } from "@/lib/types";

/**
 * Local retrieval engine (SQLite-friendly) — BM25/IDF lexical ranking.
 *
 * DECISION (D36, see DECISIONS.md): PostgreSQL + pgvector remains the
 * production target for semantic retrieval, but until then the engine now
 * ranks with Okapi BM25 (k1=1.2, b=0.75) over Arabic-normalized term
 * frequencies — a real relevance model with IDF weighting, replacing the
 * IDF-less TF-cosine of "tfidf-v1" (which scored common corpus terms as
 * strongly as rare discriminative ones). Deterministic, tenant-safe, zero
 * external dependencies. The retrieval interface stays vector-shaped so the
 * embedding backend can be swapped without touching callers.
 *
 * EMBEDDING MODEL HISTORY: tfidf-v1 (L2-normalized TF + cosine) → bm25-v1
 * (raw TF counts + BM25/IDF). Chunks store their model version; retrieve()
 * skips stale-version chunks and POST /api/knowledge/reindex re-embeds them
 * from stored content (ISSUE-121 migration path).
 */

const AR_STOPWORDS = new Set([
  "في","من","على","عن","الى","إلى","هل","ما","ماذا","هذا","هذه","ذلك","التي","الذي","او","أو","و","ثم","لكن","ان","أن","إن","كان","يكون","مع","كل","بعد","قبل","عند","عندما","حتى","اذا","إذا","لا","لم","لن","قد","هو","هي","هم","انت","أنت","انتم","نحن","ايضا","أيضا","كما","بين","فى","ليس","به","له","بها","لها","يمكن","يرجى","اريد","أريد","هلا","مرحبا","شكرا",
]);
const EN_STOPWORDS = new Set([
  "the","a","an","is","are","was","were","be","been","to","of","in","on","at","for","with","and","or","but","if","then","else","when","what","which","who","whom","this","that","these","those","it","its","as","by","from","up","about","into","over","after","do","does","did","can","could","should","would","will","shall","may","might","must","have","has","had","i","you","we","they","he","she","them","your","my","our","please","hi","hello","thanks","thank",
]);

export function normalizeArabic(text: string): string {
  return text
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "") // tashkeel + tatweel
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ة/g, "ه");
}

export function tokenize(text: string): string[] {
  const norm = normalizeArabic(text.toLowerCase());
  const raw = norm.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const out: string[] = [];
  for (const w of raw) {
    if (w.length < 2) continue;
    if (AR_STOPWORDS.has(w) || EN_STOPWORDS.has(w)) continue;
    let t = w;
    // light Arabic prefix stripping (ال، وال، بال، ك، ف، ب، و)
    if (/^وال/.test(t)) t = t.slice(3);
    else if (/^بال/.test(t)) t = t.slice(3);
    else if (/^ال/.test(t)) t = t.slice(2);
    else if (/^[وفبك]/.test(t) && t.length > 3) t = t.slice(1);
    if (AR_STOPWORDS.has(t)) continue;
    out.push(t);
  }
  return out;
}

export function hashContent(content: string): string {
  return createHash("sha1").update(content).digest("hex");
}

/** Split into overlapping chunks on sentence boundaries (~750 chars). */
export function chunkText(text: string, maxLen = 750, overlap = 100): string[] {
  const clean = text.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (clean.length <= maxLen) return clean ? [clean] : [];
  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + maxLen, clean.length);
    if (end < clean.length) {
      const slice = clean.slice(start, end);
      const lastBreak = Math.max(slice.lastIndexOf("\n"), slice.lastIndexOf(". "), slice.lastIndexOf("۔ "), slice.lastIndexOf("؟"), slice.lastIndexOf("!"));
      if (lastBreak > maxLen * 0.5) end = start + lastBreak + 1;
    }
    chunks.push(clean.slice(start, end).trim());
    if (end >= clean.length) break;
    start = end - overlap;
  }
  return chunks.filter((c) => c.length > 20);
}

export function buildEmbedding(content: string): { vector: Record<string, number>; terms: number } {
  const tokens = tokenize(content);
  return { vector: buildEmbeddingFromTokens(tokens), terms: tokens.length };
}

/** bm25-v1 chunk vector: RAW term frequencies (integer counts). The tfidf-v1
 *  format stored L2-normalized floats — those chunks are excluded by the
 *  embeddingModel filter and re-embedded by reindexOrgStale(). */
function buildEmbeddingFromTokens(tokens: string[]): Record<string, number> {
  const freq: Record<string, number> = {};
  for (const t of tokens) freq[t] = (freq[t] ?? 0) + 1;
  return freq;
}

/** True cosine similarity (L2-normalizes both inputs). Kept exported as the
 *  legacy scoring primitive — pinned by tests and used by the eval harness to
 *  regression-compare the old tfidf-v1 behavior against BM25. */
export function cosine(a: Record<string, number>, b: Record<string, number>): number {
  const norm = (v: Record<string, number>): number =>
    Math.sqrt(Object.values(v).reduce((s, x) => s + x * x, 0)) || 1;
  const na = norm(a);
  const nb = norm(b);
  const [small, large] = Object.keys(a).length < Object.keys(b).length ? [a, b] : [b, a];
  let dot = 0;
  for (const [k, v] of Object.entries(small)) {
    const w = large[k];
    if (w) dot += (v / na) * (w / nb);
  }
  return dot;
}

// ─── BM25 scoring core (ISSUE-121, D36) ───

/** A scored document: raw term-frequency map + token length. */
export interface Bm25Doc {
  tf: Record<string, number>;
  length: number;
}

export const BM25_DEFAULTS = { k1: 1.2, b: 0.75 } as const;

/** Okapi BM25 with probabilistic IDF (always ≥ ln(1), never negative).
 *  Pure function over the corpus slice — the retrieval eval harness pins
 *  behavior here WITHOUT any DB dependency (D36: eval-harness-first law). */
export function bm25Scores(
  queryTokens: string[],
  docs: Bm25Doc[],
  opts: { k1?: number; b?: number } = {},
): number[] {
  const k1 = opts.k1 ?? BM25_DEFAULTS.k1;
  const b = opts.b ?? BM25_DEFAULTS.b;
  const N = docs.length;
  if (N === 0) return [];
  const terms = [...new Set(queryTokens)]; // query treated as a term set (Lucene-style)
  if (terms.length === 0) return docs.map(() => 0);
  const df = new Map<string, number>();
  for (const d of docs) {
    for (const t of terms) if (d.tf[t]) df.set(t, (df.get(t) ?? 0) + 1);
  }
  const avgdl = docs.reduce((s, d) => s + (d.length || 1), 0) / N;
  return docs.map((d) => {
    const dl = d.length || 1;
    let score = 0;
    for (const t of terms) {
      const f = d.tf[t];
      if (!f) continue;
      const n = df.get(t) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += (idf * (f * (k1 + 1))) / (f + k1 * (1 - b + (b * dl) / avgdl));
    }
    return score;
  });
}

export interface RetrievedChunk {
  chunkId: string;
  sourceId: string;
  title: string;
  idx: number;
  content: string;
  score: number;
}

// ─── retrieve() vector cache (PERF-1) ───
// The chat hot path previously re-fetched up to 4000 chunk rows (full
// embedding JSON column) and JSON.parsed every one on EVERY turn. Vectors are
// immutable per chunk (ingest/reindex swap rows atomically), so a short-TTL
// per-org cache invalidated by the ingest/delete paths is safe. Per-instance
// posture — ISSUE-014/017 (Postgres, multi-instance) moves this to a shared
// layer; the TTL bounds staleness for any missed invalidation path.
interface CachedChunk {
  id: string;
  sourceId: string;
  agentId: string | null;
  idx: number;
  content: string;
  /** bm25-v1: raw term frequencies. */
  vec: Record<string, number>;
  /** Token count — BM25 document length (schema column `terms`). */
  terms: number;
}
const VECTOR_CACHE_TTL_MS = 60_000;
const VECTOR_CACHE_MAX_ORGS = 20;
const vectorCache = new Map<string, { at: number; chunks: CachedChunk[] }>();

/** Called by ingest/reindex/delete paths after any chunk mutation. R3 (PF-1):
 * entries are keyed per org×agent (`orgId:agentId`) — sweep the org's keys. */
export function invalidateRagCache(orgId: string): void {
  for (const k of [...vectorCache.keys()]) {
    if (k === orgId || k.startsWith(`${orgId}:`)) vectorCache.delete(k);
  }
}

/**
 * Version tag stamped on every chunk at ingest time. When the retrieval engine
 * changes (tokenizer, normalization, vector shape) bump this — retrieve()
 * silently skips chunks stamped with an older version (they would score
 * wrongly against new-model queries), and reindexOrgStale() re-embeds them
 * from their stored content without needing the original raw text.
 */
export const EMBEDDING_MODEL = "bm25-v1";

/**
 * Lightweight cross-lingual query expansion (EN query → Arabic knowledge).
 * Documented in DECISIONS.md — replaced by multilingual embeddings in production.
 * Exported for the retrieval eval harness (tests/unit/retrieval-eval.test.ts)
 * so the golden set scores with the EXACT production query pipeline.
 */
export const BILINGUAL_EXPANSION: Record<string, string[]> = {
  shipping: ["شحن", "توصيل"],
  delivery: ["توصيل", "شحن"],
  price: ["سعر", "اسعار", "أسعار", "كم", "ريال"],
  prices: ["سعر", "اسعار", "أسعار"],
  cost: ["سعر", "تكلفه"],
  how: ["كم"],
  much: ["كم"],
  return: ["ارجاع", "استبدال", "إرجاع"],
  refund: ["استرداد", "ارجاع"],
  payment: ["دفع", "مدى", "فيزا"],
  pay: ["دفع"],
  book: ["حجز", "موعد"],
  booking: ["حجز", "موعد"],
  appointment: ["موعد", "حجز"],
  hours: ["دوام", "ساعات"],
  open: ["دوام"],
  free: ["مجاني", "مجانا"],
  track: ["تتبع", "طلب"],
  order: ["طلب", "طلبي"],
  store: ["متجر", "فرع"],
  branch: ["فرع", "فروع"],
  gift: ["هدايا", "هدية"],
  perfume: ["عطر", "عطور"],
  perfumes: ["عطر", "عطور"],
  warranty: ["ضمان"],
  discount: ["خصم", "عرض", "تخفيض"],
  offer: ["عرض", "خصم"],
  contact: ["تواصل", "رقم"],
  whatsapp: ["واتساب"],
  vat: ["ضريبه", "فاتوره", "ضريبة"],
  invoice: ["فاتوره", "فاتورة"],
  location: ["موقع", "فرع", "عنوان"],
  address: ["عنوان", "موقع"],
};

/** Production query pipeline: tokenize (Arabic-normalized) + bilingual
 *  expansion. Exported (ISSUE-125, R-1 review F4) so the retrieval eval
 *  harness scores with the EXACT production path instead of re-implementing
 *  it — a re-implementation could silently diverge, the failure mode D36's
 *  eval-harness-first law exists to prevent. */
export function expandQueryTokens(text: string): string[] {
  const base = tokenize(text);
  const extra: string[] = [];
  const lower = text.toLowerCase();
  for (const [en, arList] of Object.entries(BILINGUAL_EXPANSION)) {
    if (lower.includes(en)) extra.push(...arList);
  }
  return [...base, ...extra];
}

/** Tenant-scoped retrieval over an agent's knowledge (agentId=null → all org sources).
 *  minScore is a BM25 threshold: 0 = no term overlap; ≈0.2–0.4 = only
 *  common-term noise; ≥1 = at least one rare, discriminative term match
 *  (typical idf for df=1 in a 20-chunk corpus ≈ ln(14) ≈ 2.6). */
export async function retrieve(orgId: string, agentId: string | null, query: string, topK = 5, minScore = 0.3): Promise<RetrievedChunk[]> {
  // BM25 query terms (Arabic-normalized + bilingual expansion); the legacy
  // pre-built query vector is gone — bm25Scores consumes tokens directly.
  // An agent's turns see its own sources PLUS org-level sources (agentId=null).
  // Previously the filter was `{ orgId, agentId }`, which permanently hid
  // org-wide sources from every agent even though the UI creates them.
  const where = {
    orgId,
    embeddingModel: EMBEDDING_MODEL, // stale-model chunks are excluded, not scored
    ...(agentId ? { OR: [{ agentId }, { agentId: null }] } : {}),
  };
  // R3 (PF-1): key the cache PER AGENT — the org-only key made a warm entry
  // populated for agent A hide agent B's own chunks for one TTL window (the
  // DB fetch above filters to A's sources + org-wide ones, so B's turn served
  // from that entry answered without B's own knowledge). Cross-org safety is
  // unchanged: every key still carries the orgId prefix.
  const cacheKey = `${orgId}:${agentId ?? "*"}`;
  const fresh = vectorCache.get(cacheKey);
  let chunks: CachedChunk[];
  if (fresh && Date.now() - fresh.at < VECTOR_CACHE_TTL_MS) {
    chunks = agentId ? fresh.chunks.filter((c) => c.agentId === agentId || c.agentId === null) : fresh.chunks;
  } else {
    const rows = await db.knowledgeChunk.findMany({
      where,
      select: { id: true, sourceId: true, agentId: true, idx: true, content: true, embedding: true, terms: true },
      take: 4000, // hard safety bound
    });
    chunks = [];
    for (const c of rows) {
      try {
        chunks.push({ id: c.id, sourceId: c.sourceId, agentId: c.agentId, idx: c.idx, content: c.content, vec: JSON.parse(c.embedding), terms: c.terms });
      } catch {
        continue; // unparsable embedding — previously skipped at score time
      }
    }
    // Simple insertion-order eviction — the cache is a hot-path accelerator,
    // not a source of truth (bounded to VECTOR_CACHE_MAX_ORGS org×agent
    // entries).
    if (vectorCache.size >= VECTOR_CACHE_MAX_ORGS) {
      const oldest = vectorCache.keys().next().value;
      if (oldest) vectorCache.delete(oldest);
    }
    vectorCache.set(cacheKey, { at: Date.now(), chunks });
  }
  if (chunks.length === 0) return [];
  const sourceIds = [...new Set(chunks.map((c) => c.sourceId))];
  const sources = await db.knowledgeSource.findMany({
    where: { id: { in: sourceIds }, status: "READY" },
    select: { id: true, title: true },
  });
  const titleMap = new Map(sources.map((s) => [s.id, s.title]));
  const scored: RetrievedChunk[] = [];
  const scores = bm25Scores(expandQueryTokens(query), chunks.map((c) => ({ tf: c.vec, length: c.terms })));
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    const title = titleMap.get(c.sourceId);
    if (!title) continue; // skip chunks whose source is not READY
    const score = scores[i];
    if (score >= minScore) {
      scored.push({ chunkId: c.id, sourceId: c.sourceId, title, idx: c.idx, content: c.content, score });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  // dedupe near-identical chunks by leading content
  const seen = new Set<string>();
  const out: RetrievedChunk[] = [];
  for (const s of scored) {
    const key = s.content.slice(0, 80);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= topK) break;
  }
  return out;
}

export function citationsOf(chunks: RetrievedChunk[]): Citation[] {
  // BM25 scores are unbounded (≥0) while the citation chip renders
  // "relevance %" on a 0–1 scale — map monotonically with s/(s+1)
  // (0→0%, 1→50%, 3→75%, saturating at 100%). Relative order is preserved.
  return chunks.map((c) => ({ sourceId: c.sourceId, title: c.title, idx: c.idx, score: Math.round((c.score / (c.score + 1)) * 1000) / 1000 }));
}
