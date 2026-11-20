import "server-only";
import { db } from "@/lib/db";
import { normalizeArabic } from "./rag";

/**
 * ISSUE-125 — knowledge-gap mining.
 *
 * Surfaces the visitor questions the org's knowledge base fails to answer,
 * ranked by frequency, so the operator knows what to write next. Two signals,
 * both already persisted per AI reply:
 *
 *   ESCALATED  (strong) — the model declared [[ESCALATE:INSUFFICIENT_INFO]];
 *                         stamped on the reply's meta as the raw
 *                         language-independent key (chat-engine, ISSUE-125).
 *   UNGROUNDED (soft)   — a delivered AI answer whose meta.citations is
 *                         empty/absent (the exact predicate ISSUE-123's
 *                         groundedAnswers aggregate uses).
 *
 * A mid-stream provider failure (deliveryStatus FAILED) is a DELIVERY
 * failure, not a knowledge failure — excluded from both signals (R-1 review
 * finding F2; same law as the groundedAnswers denominator).
 *
 * Grouping reuses retrieval's Arabic normalization (D36 one-law principle):
 * orthographic variants (hamza seats, tashkeel, ta-marbuta, case, punctuation)
 * of the same question merge into one row.
 */

/** Hard bound on candidate signal rows examined per request — the analytics
 *  overview is a synchronous GET; an org drowning in ungrounded answers must
 *  not turn it into a table scan. Most-recent signals win the budget. */
export const GAP_SCAN_CAP = 1000;

/** Max grouped questions returned (ranked by count). */
export const GAP_TOP_N = 20;

export interface KnowledgeGapItem {
  question: string;
  count: number;
  escalated: number;
  ungrounded: number;
  lastAskedAt: string;
  conversationId: string;
}

/** Grouping key for a visitor question — the SAME Arabic-normalization law
 *  retrieval uses (rag.normalizeArabic), plus punctuation→space folding and
 *  whitespace collapse. Capped so pathological input can't blow up the key
 *  space. Empty key (e.g. pure-punctuation question) groups nothing. */
export function normalizeGapKey(question: string): string {
  return normalizeArabic(question.toLowerCase())
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

/** One gap signal as fetched from the DB (question = the visitor message
 *  immediately preceding the AI reply; null when none exists — e.g. a
 *  hand-seeded greeting-like row — and dropped by the grouping). */
export interface GapSignalRow {
  at: Date;
  conversationId: string;
  question: string | null;
  escalated: boolean;
}

/** Pure grouping over fetched signal rows — unit-testable without a DB.
 *  Display question + deep-link conversation = the MOST RECENT variant of
 *  the group (the list stays current as phrasing drifts). */
export function groupGapRows(rows: GapSignalRow[]): KnowledgeGapItem[] {
  const groups = new Map<
    string,
    { question: string; count: number; escalated: number; ungrounded: number; lastAskedAt: Date; conversationId: string }
  >();
  for (const r of rows) {
    if (!r.question) continue;
    const key = normalizeGapKey(r.question);
    if (!key) continue;
    const g =
      groups.get(key) ??
      { question: r.question, count: 0, escalated: 0, ungrounded: 0, lastAskedAt: r.at, conversationId: r.conversationId };
    g.count += 1;
    if (r.escalated) g.escalated += 1;
    else g.ungrounded += 1;
    if (r.at.getTime() >= g.lastAskedAt.getTime()) {
      g.lastAskedAt = r.at;
      g.question = r.question;
      g.conversationId = r.conversationId;
    }
    groups.set(key, g);
  }
  return [...groups.values()]
    .sort((a, b) => b.count - a.count || b.lastAskedAt.getTime() - a.lastAskedAt.getTime())
    .slice(0, GAP_TOP_N)
    .map((g) => ({ ...g, lastAskedAt: g.lastAskedAt.toISOString() }));
}

/**
 * Mine the org's gap signals in [start, end]. SQL-side pairing + filtering
 * (org-scoped, non-PLAYGROUND, delivered-only, question-paired via correlated
 * subquery on the [conversationId, createdAt] index); JS-side normalization
 * grouping (SQLite has no Unicode folding — the normalizer lives in rag.ts).
 *
 * `capped` = the scan bound was hit: the items still rank the most recent
 * GAP_SCAN_CAP signals, and the UI says so (honesty law — never a silent
 * truncation).
 */
export async function mineKnowledgeGaps(
  orgId: string,
  start: Date,
  end: Date,
): Promise<{ items: KnowledgeGapItem[]; capped: boolean }> {
  // CASE-wrapped JSON walks throughout (repo law, ISSUE-123): json_extract
  // RAISES on malformed JSON, so json_valid is checked first inside every
  // CASE — a hand-edited meta row can never 500 the analytics overview.
  const rows = await db.$queryRawUnsafe<{ at: Date; conversationId: string; question: string | null; escalated: number }[]>(
    `SELECT * FROM (
       SELECT m."createdAt" AS at, m."conversationId" AS conversationId,
         (SELECT v."content" FROM "Message" v
           WHERE v."conversationId" = m."conversationId" AND v."senderType" = 'VISITOR'
             AND v."createdAt" <= m."createdAt" AND v."id" != m."id"
           ORDER BY v."createdAt" DESC LIMIT 1) AS question,
         CASE WHEN m."meta" IS NULL OR json_valid(m."meta") = 0 THEN 0
              WHEN json_extract(m."meta", '$.escalationReason') = 'INSUFFICIENT_INFO' THEN 1
              ELSE 0 END AS escalated
       FROM "Message" m JOIN "Conversation" c ON c."id" = m."conversationId"
       WHERE m."orgId" = ? AND c."channel" != 'PLAYGROUND' AND m."senderType" = 'AI'
         AND m."deliveryStatus" != 'FAILED'
         AND m."createdAt" >= ? AND m."createdAt" <= ?
         AND (
           CASE WHEN m."meta" IS NULL OR json_valid(m."meta") = 0 THEN 1
                WHEN json_extract(m."meta", '$.citations') IS NULL THEN 1
                WHEN json_array_length(json_extract(m."meta", '$.citations')) = 0 THEN 1
                ELSE 0 END = 1
           OR CASE WHEN m."meta" IS NULL OR json_valid(m."meta") = 0 THEN 0
                WHEN json_extract(m."meta", '$.escalationReason') = 'INSUFFICIENT_INFO' THEN 1
                ELSE 0 END = 1
         )
       ORDER BY m."createdAt" DESC
     ) g WHERE g.question IS NOT NULL
     ORDER BY g.at DESC
     LIMIT ${GAP_SCAN_CAP}`,
    orgId, start, end,
  );
  const items = groupGapRows(
    rows.map((r) => ({ at: new Date(r.at), conversationId: r.conversationId, question: r.question, escalated: !!r.escalated })),
  );
  return { items, capped: rows.length >= GAP_SCAN_CAP };
}
