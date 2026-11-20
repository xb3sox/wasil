import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { riyadhDayKey } from "@/lib/tz";
import { getEntitlements, currentPeriodStart } from "@/lib/server/usage";
import { mineKnowledgeGaps } from "@/lib/server/knowledge-gaps";
import type { AnalyticsOverview } from "@/lib/types";

/** Product-journey funnel events (ISSUE-110 phase 7) — lifetime org journey steps. */
const JOURNEY_EVENT_TYPES: string[] = [
  "signup_completed",
  "first_source_added",
  "first_grounded_answer",
  "agent_published",
  "first_live_conversation",
  "upgrade_completed",
];

// Topic extraction: function words only — no new deps, pure token counting.
// Includes the core Arabic/English stopwords plus common un-hamzated spellings
// and Gulf-dialect question words (ايش/وش/ليش) the product actually receives.
const STOPWORDS = new Set([
  // Arabic
  "من", "في", "على", "عن", "هذا", "هذه", "ما", "هل", "أنا", "أنت", "نحن", "هو", "هم",
  "كان", "إلى", "أو", "ثم", "لقد", "حتى", "إذا", "كل", "بعض", "غير", "عند", "لكن", "أن", "إن",
  "لما", "كيف", "متى", "أين", "ماذا", "لماذا",
  // Arabic — un-hamzated / dialect spellings
  "انا", "انت", "الى", "اذا", "الي", "علي", "ان", "هذي", "اللي", "بس", "عشان", "ايش", "وش", "ليش", "عندي", "معي",
  // English
  "how", "what", "when", "where", "the", "a", "an", "is", "are", "of", "to", "for",
  "with", "this", "that", "and", "or", "not", "i", "you", "we", "it", "is", "was",
]);

/** Top tokens across visitor questions — lowercase, punctuation-stripped, stopword-filtered. */
function topTopics(texts: string[]): { token: string; count: number }[] {
  const freq = new Map<string, number>();
  for (const text of texts) {
    const tokens = text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ") // punctuation → separator
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !STOPWORDS.has(t));
    for (const t of tokens) freq.set(t, (freq.get(t) ?? 0) + 1);
  }
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([token, count]) => ({ token, count }));
}

function rangeToDates(range: string, from?: string, to?: string): { start: Date; end: Date; key: string } {
  const now = new Date();
  if (range === "today") {
    const dayKey = riyadhDayKey(now);
    const start = new Date(`${dayKey}T00:00:00+03:00`);
    return { start, end: now, key: "today" };
  }
  if (range === "custom" && from && to) {
    const start = new Date(`${from}T00:00:00+03:00`);
    const end = new Date(`${to}T23:59:59+03:00`);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) {
      throw new HttpError("VALIDATION", "نطاق تاريخ غير صالح", 400);
    }
    // The series bucketing loads every row's createdAt in range — a 10-year
    // span is a self-DoS. Hard-cap at 366 days.
    if (end.getTime() - start.getTime() > 366 * 24 * 3600 * 1000) {
      throw new HttpError("VALIDATION", "النطاق المخصص يتجاوز 366 يومًا", 400);
    }
    return { start, end, key: "custom" };
  }
  const days = range === "7d" ? 7 : 30;
  // Normalize N-day windows to Riyadh DAY boundaries like the today/custom
  // branches: a raw `now - N days` cutoff starts mid-day, so the first series
  // bucket was a partial day (and the totals window disagreed with the bucket
  // sums). start = Riyadh midnight of (N-1) days ago → exactly N day buckets
  // ending "now" (today's bucket stays partial by definition of "last N days").
  const startDayKey = riyadhDayKey(new Date(now.getTime() - (days - 1) * 24 * 3600 * 1000));
  return { start: new Date(`${startDayKey}T00:00:00+03:00`), end: now, key: range };
}

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth("VIEWER");
    const sp = req.nextUrl.searchParams;
    const { start, end, key } = rangeToDates(sp.get("range") ?? "7d", sp.get("from") ?? undefined, sp.get("to") ?? undefined);

    const [convs, messages, aiHandled, escalations, resolved, leads, appointments, usageAgg, resolvedInRange] = await Promise.all([
      // ISSUE-110 phase 1: every live metric excludes PLAYGROUND threads —
      // they are internal tests, not customer traffic.
      db.conversation.count({ where: { orgId: ctx.orgId, channel: { not: "PLAYGROUND" }, createdAt: { gte: start, lte: end } } }),
      db.message.count({ where: { orgId: ctx.orgId, createdAt: { gte: start, lte: end }, senderType: { in: ["VISITOR", "AI"] }, conversation: { channel: { not: "PLAYGROUND" } } } }),
      db.conversation.count({ where: { orgId: ctx.orgId, channel: { not: "PLAYGROUND" }, createdAt: { gte: start, lte: end }, status: { in: ["AI_HANDLING", "RESOLVED", "WAITING", "OPEN"] }, handlingMode: "AI" } }),
      db.analyticsEvent.count({ where: { orgId: ctx.orgId, eventType: "escalated", occurredAt: { gte: start, lte: end } } }),
      db.conversation.count({ where: { orgId: ctx.orgId, channel: { not: "PLAYGROUND" }, createdAt: { gte: start, lte: end }, status: "RESOLVED" } }),
      db.lead.count({ where: { orgId: ctx.orgId, source: { not: "PLAYGROUND" }, createdAt: { gte: start, lte: end } } }),
      db.appointmentRequest.count({ where: { orgId: ctx.orgId, createdAt: { gte: start, lte: end }, conversation: { channel: { not: "PLAYGROUND" } } } }),
      db.usageRecord.aggregate({
        where: { orgId: ctx.orgId, createdAt: { gte: start, lte: end } },
        _sum: { inputTokens: true, outputTokens: true, providerCost: true, billableUnits: true },
      }),
      // Resolution-rate numerator: RESOLVED threads whose lastMessageAt (the
      // schema has no resolvedAt column; final activity is the closest cheap
      // proxy for the resolution moment) falls in the range.
      db.conversation.count({ where: { orgId: ctx.orgId, channel: { not: "PLAYGROUND" }, status: "RESOLVED", lastMessageAt: { gte: start, lte: end } } }),
    ]);

    // Resolution rate = resolved-in-range ÷ created-in-range × 100, one decimal
    // (×1000 then ÷10 = round the PERCENT to 1 decimal; e.g. 1/97 → 1.0).
    // `convs` is exactly the created-in-range denominator already computed above;
    // null when it is 0 — a fake 0% would mislead a brand-new workspace.
    const resolutionRate = convs === 0 ? null : Math.round((resolvedInRange / convs) * 1000) / 10;

    // Day-bucketed series in Asia/Riyadh — DB-2 (audit): loading every row's
    // createdAt into memory is a self-DoS on wide ranges. SQL-side bucketing
    // instead. NOTE: Prisma/SQLite stores DateTime as INTEGER milliseconds, so
    // strftime needs a unixepoch conversion; the '+3 hours' modifier reproduces
    // riyadhDayKey (+03:00, no DST) exactly — probe-verified against the dev DB.
    // Bucket semantics are unchanged: a day appears iff ANY series has a row,
    // other series zero-filled (same as the old ensure() fold).
    // NOTE: the JOIN queries alias the table (`m`, `l`) — their bucket
    // expression must QUALIFY "createdAt" or SQLite rejects it as ambiguous.
    const DAY_BUCKET_EXPR = `strftime('%Y-%m-%d', "createdAt" / 1000, 'unixepoch', '+3 hours')`;
    const bucketOf = (col: string) => `strftime('%Y-%m-%d', ${col} / 1000, 'unixepoch', '+3 hours')`;
    const [convBuckets, msgBuckets, leadBuckets] = await Promise.all([
      db.$queryRawUnsafe<{ day: string; n: number }[]>(
        `SELECT ${DAY_BUCKET_EXPR} AS day, COUNT(*) AS n FROM "Conversation" WHERE "orgId" = ? AND "channel" != 'PLAYGROUND' AND "createdAt" >= ? AND "createdAt" <= ? GROUP BY day`,
        ctx.orgId, start, end,
      ),
      db.$queryRawUnsafe<{ day: string; n: number }[]>(
        `SELECT ${bucketOf('m."createdAt"')} AS day, COUNT(*) AS n FROM "Message" m JOIN "Conversation" c ON c."id" = m."conversationId" WHERE m."orgId" = ? AND c."channel" != 'PLAYGROUND' AND m."senderType" IN ('VISITOR','AI') AND m."createdAt" >= ? AND m."createdAt" <= ? GROUP BY day`,
        ctx.orgId, start, end,
      ),
      db.$queryRawUnsafe<{ day: string; n: number }[]>(
        // Single-table scan with the source filter (mirrors the creation
        // channel) — a JOIN would drop leads whose conversation was deleted.
        `SELECT ${bucketOf('"createdAt"')} AS day, COUNT(*) AS n FROM "Lead" WHERE "orgId" = ? AND "source" != 'PLAYGROUND' AND "createdAt" >= ? AND "createdAt" <= ? GROUP BY day`,
        ctx.orgId, start, end,
      ),
    ]);
    const buckets = new Map<string, { conversations: number; messages: number; leads: number }>();
    const ensure = (k: string) => {
      if (!buckets.has(k)) buckets.set(k, { conversations: 0, messages: 0, leads: 0 });
      return buckets.get(k)!;
    };
    for (const r of convBuckets) ensure(r.day).conversations += Number(r.n);
    for (const r of msgBuckets) ensure(r.day).messages += Number(r.n);
    for (const r of leadBuckets) ensure(r.day).leads += Number(r.n);
    // Zero-filled series: EVERY Riyadh day in the range appears, even with
    // all-zero counts (ISSUE-093). The previous "day appears iff it has a
    // row" fold collapsed sparse data to a single point, and a one-point
    // series renders as two lone dots with no trend line — the flow chart
    // read as broken on exactly the workspaces that need it most (new orgs,
    // quiet days). `start` is always Riyadh midnight (rangeToDates), +03:00
    // has no DST, so stepping 24h from `start` lands on each day boundary
    // through `end` (today stays a partial bucket by definition).
    const series = [];
    for (let t = start.getTime(); t <= end.getTime(); t += 24 * 3600 * 1000) {
      const day = riyadhDayKey(new Date(t));
      const b = buckets.get(day) ?? { conversations: 0, messages: 0, leads: 0 };
      series.push({ day, ...b });
    }

    const channelGroups = await db.conversation.groupBy({
      by: ["channel"],
      where: { orgId: ctx.orgId, channel: { not: "PLAYGROUND" }, createdAt: { gte: start, lte: end } },
      _count: { _all: true },
    });
    const byChannel = channelGroups.map((g) => ({ channel: g.channel, count: g._count._all }));

    const leadStatus = await db.lead.groupBy({
      by: ["status"],
      where: { orgId: ctx.orgId, source: { not: "PLAYGROUND" }, createdAt: { gte: start, lte: end } },
      _count: { _all: true },
    });
    const leadsByStatus = leadStatus.map((g) => ({ status: g.status, count: g._count._all }));

    // API-2/PERF-3 (audit): the per-agent 6-count loop was N×6 sequential-ish
    // queries per request (a 12-agent org = 72+). Fold each metric into ONE
    // aggregate over the whole org and index by agentId below. The two
    // relation-scoped metrics (Message/Lead have no agentId column) use a
    // parameterized join — raw SQL because Prisma groupBy cannot join.
    const agents = await db.agent.findMany({
      where: { orgId: ctx.orgId, status: { not: "ARCHIVED" } },
      select: { id: true, name: true },
    });
    const [convByAgent, msgByAgent, escByAgent, leadByAgent, srcByAgentStatus] = await Promise.all([
      db.conversation.groupBy({
        by: ["agentId"],
        where: { orgId: ctx.orgId, channel: { not: "PLAYGROUND" }, createdAt: { gte: start, lte: end } },
        _count: { _all: true },
      }),
      db.$queryRawUnsafe<{ agent: string | null; n: number }[]>(
        `SELECT c."agentId" AS agent, COUNT(*) AS n FROM "Message" m JOIN "Conversation" c ON c."id" = m."conversationId" WHERE m."orgId" = ? AND c."channel" != 'PLAYGROUND' AND m."senderType" IN ('VISITOR','AI') AND m."createdAt" >= ? AND m."createdAt" <= ? GROUP BY c."agentId"`,
        ctx.orgId, start, end,
      ),
      db.analyticsEvent.groupBy({
        by: ["agentId"],
        where: { orgId: ctx.orgId, eventType: "escalated", occurredAt: { gte: start, lte: end } },
        _count: { _all: true },
      }),
      db.$queryRawUnsafe<{ agent: string | null; n: number }[]>(
        `SELECT c."agentId" AS agent, COUNT(*) AS n FROM "Lead" l JOIN "Conversation" c ON c."id" = l."conversationId" WHERE l."orgId" = ? AND c."channel" != 'PLAYGROUND' AND l."createdAt" >= ? AND l."createdAt" <= ? GROUP BY c."agentId"`,
        ctx.orgId, start, end,
      ),
      db.knowledgeSource.groupBy({
        by: ["agentId", "status"],
        where: { orgId: ctx.orgId },
        _count: { _all: true },
      }),
    ]);
    const convCountOf = new Map(convByAgent.map((g) => [g.agentId, g._count._all]));
    const msgCountOf = new Map(msgByAgent.map((g) => [g.agent, Number(g.n)])); // raw COUNT(*) is BigInt → Number()
    const escCountOf = new Map(escByAgent.map((g) => [g.agentId, g._count._all]));
    const leadCountOf = new Map(leadByAgent.map((g) => [g.agent, Number(g.n)]));
    const readyOf = new Map<string, number>();
    const totalOf = new Map<string, number>();
    for (const g of srcByAgentStatus) {
      if (g.agentId == null) continue;
      totalOf.set(g.agentId, (totalOf.get(g.agentId) ?? 0) + g._count._all);
      if (g.status === "READY") readyOf.set(g.agentId, g._count._all);
    }
    const agentRows = agents.map((a) => {
      const convCount = convCountOf.get(a.id) ?? 0;
      const escCount = escCountOf.get(a.id) ?? 0;
      const leadCount = leadCountOf.get(a.id) ?? 0;
      const readySrc = readyOf.get(a.id) ?? 0;
      const totalSrc = totalOf.get(a.id) ?? 0;
      return {
        id: a.id,
        name: a.name,
        conversations: convCount,
        messages: msgCountOf.get(a.id) ?? 0,
        escalationRate: convCount === 0 ? 0 : escCount / convCount,
        leadRate: convCount === 0 ? 0 : leadCount / convCount,
        coverage: totalSrc === 0 ? 0 : readySrc / totalSrc,
      };
    });

    // Plan cap comes straight from entitlements — the client previously got a
    // hardcoded 0 here and rendered "42 / 0" with a full red usage bar.
    let limitMessages = 0;
    try {
      limitMessages = (await getEntitlements(ctx.orgId)).messagesPerMonth;
    } catch {
      /* org missing — keep 0 */
    }

    // The meter pairs "used / monthly limit", so the numerator must cover the
    // SAME billing period as the denominator — a range-scoped sum (default 7d)
    // under-reported quota consumption and showed a deceptively low bar.
    const monthAgg = await db.usageRecord.aggregate({
      where: { orgId: ctx.orgId, createdAt: { gte: currentPeriodStart() }, operation: "CHAT" },
      _sum: { billableUnits: true, inputTokens: true, outputTokens: true, providerCost: true },
    });

    const usage = {
      usedMessages: monthAgg._sum.billableUnits ?? 0,
      inputTokens: usageAgg._sum.inputTokens ?? 0,
      outputTokens: usageAgg._sum.outputTokens ?? 0,
      providerCost: usageAgg._sum.providerCost ?? 0,
      billableUnits: usageAgg._sum.billableUnits ?? 0,
      limitMessages,
      periodStart: start.toISOString(),
    };

    // ── CSAT: visitor thumbs on AI replies, rated within the same range ──
    // NOTE: the Message table has no rating-timestamp column (schema frozen),
    // so "rated at" cannot be isolated from "message created at". The window
    // therefore scans only the RATED subset (rating "UP"/"DOWN" implies
    // non-null — unrated messages are filtered by the index) and counts
    // ratings on messages created in range, the closest available proxy for
    // the rating event's time.
    const [csatUp, csatDown] = await Promise.all([
      db.message.count({ where: { orgId: ctx.orgId, senderType: "AI", rating: "UP", createdAt: { gte: start, lte: end }, conversation: { channel: { not: "PLAYGROUND" } } } }),
      db.message.count({ where: { orgId: ctx.orgId, senderType: "AI", rating: "DOWN", createdAt: { gte: start, lte: end }, conversation: { channel: { not: "PLAYGROUND" } } } }),
    ]);
    const csatTotal = csatUp + csatDown;
    const csat = {
      up: csatUp,
      down: csatDown,
      total: csatTotal,
      scorePct: csatTotal === 0 ? null : Math.round((csatUp * 100) / csatTotal),
    };

    // ── Topics: most frequent tokens across visitor questions in range ──
    // Bounded scan: ≤500 most recent messages, content column only — the full
    // table scan used to load EVERY visitor message's content into memory on
    // a 30d window for a token-frequency summary.
    const visitorMsgs = await db.message.findMany({
      where: { orgId: ctx.orgId, senderType: "VISITOR", createdAt: { gte: start, lte: end }, conversation: { channel: { not: "PLAYGROUND" } } },
      select: { content: true },
      orderBy: { createdAt: "desc" },
      take: 500,
    });
    const topics = topTopics(visitorMsgs.map((m) => m.content));

    // ── Unanswered: conversations created in range that a human must still own ──
    const [escalatedNow, unresolvedNow] = await Promise.all([
      db.conversation.count({ where: { orgId: ctx.orgId, channel: { not: "PLAYGROUND" }, createdAt: { gte: start, lte: end }, status: "ESCALATED" } }),
      db.conversation.count({ where: { orgId: ctx.orgId, channel: { not: "PLAYGROUND" }, createdAt: { gte: start, lte: end }, status: { not: "RESOLVED" } } }),
    ]);
    const unanswered = { escalations: escalatedNow, unresolved: unresolvedNow };

    // ── ISSUE-123: first-response time (FRT) ──
    // Cohort = conversations CREATED in range (same denominator as `convs`).
    // Per conversation: first VISITOR message → first AI/staff reply strictly
    // AFTER it — the strict-after rule excludes the AI greeting that opens a
    // widget thread before the visitor asks anything (a naive MIN() over AI
    // messages would return the greeting and fabricate a near-zero FRT).
    // Delta computed SQL-side (INTEGER ms → REAL seconds) so no BigInt crosses
    // the boundary — same law as the COUNT(*) queries above.
    const frtRows = await db.$queryRawUnsafe<{ secs: number }[]>(
      `WITH fv AS (
         SELECT m."conversationId" AS cid, MIN(m."createdAt") AS t
         FROM "Message" m JOIN "Conversation" c ON c."id" = m."conversationId"
         WHERE m."orgId" = ? AND c."channel" != 'PLAYGROUND'
           AND c."createdAt" >= ? AND c."createdAt" <= ? AND m."senderType" = 'VISITOR'
         GROUP BY m."conversationId"
       ),
       fr AS (
         SELECT m."conversationId" AS cid, MIN(m."createdAt") AS t
         FROM "Message" m JOIN fv ON fv.cid = m."conversationId"
         WHERE m."senderType" IN ('AI','AGENT') AND m."createdAt" > fv.t
         GROUP BY m."conversationId"
       )
       SELECT (fr.t - fv.t) / 1000.0 AS secs FROM fv JOIN fr ON fr.cid = fv.cid`,
      ctx.orgId, start, end,
    );
    const frtVals = frtRows.map((r) => Number(r.secs)).sort((a, b) => a - b);
    const responseTime: AnalyticsOverview["responseTime"] = frtVals.length
      ? {
          avgSeconds: Math.round((frtVals.reduce((a, b) => a + b, 0) / frtVals.length) * 10) / 10,
          medianSeconds:
            Math.round(
              (frtVals.length % 2
                ? frtVals[(frtVals.length - 1) / 2]
                : (frtVals[frtVals.length / 2 - 1] + frtVals[frtVals.length / 2]) / 2) * 10,
            ) / 10,
          measured: frtVals.length,
        }
      : { avgSeconds: null, medianSeconds: null, measured: 0 };

    // ── ISSUE-123: grounded-answer quality ──
    // An AI answer is "cited" when its persisted meta carries a non-empty
    // citations array (chat-engine writes citations: [] when retrieval found
    // nothing). CASE guards the JSON walk: json_extract RAISES on malformed
    // JSON, so json_valid is checked first inside the CASE — a hand-edited
    // row can never 500 the analytics overview.
    // ISSUE-125 (R-1 review F2): FAILED partial replies are excluded from the
    // denominator — a mid-stream provider failure is a delivery failure, not
    // an ungrounded "answer"; counting it depressed the cited-rate on
    // provider incidents. SENT/DELIVERED/PENDING rows keep the old semantics.
    const [aiAnswers, ungroundedRows] = await Promise.all([
      db.message.count({ where: { orgId: ctx.orgId, senderType: "AI", deliveryStatus: { not: "FAILED" }, createdAt: { gte: start, lte: end }, conversation: { channel: { not: "PLAYGROUND" } } } }),
      db.$queryRawUnsafe<{ n: number | bigint }[]>(
        `SELECT COUNT(*) AS n FROM "Message" m JOIN "Conversation" c ON c."id" = m."conversationId"
         WHERE m."orgId" = ? AND c."channel" != 'PLAYGROUND' AND m."senderType" = 'AI'
           AND m."deliveryStatus" != 'FAILED'
           AND m."createdAt" >= ? AND m."createdAt" <= ?
           AND CASE
             WHEN m."meta" IS NULL OR json_valid(m."meta") = 0 THEN 1
             WHEN json_extract(m."meta", '$.citations') IS NULL THEN 1
             WHEN json_array_length(json_extract(m."meta", '$.citations')) = 0 THEN 1
             ELSE 0
           END = 1`,
        ctx.orgId, start, end,
      ),
    ]);
    const ungrounded = Number(ungroundedRows[0]?.n ?? 0);
    const groundedAnswers: AnalyticsOverview["groundedAnswers"] = {
      total: aiAnswers,
      grounded: Math.max(0, aiAnswers - ungrounded),
      ungrounded,
      ratePct: aiAnswers === 0 ? null : Math.round((Math.max(0, aiAnswers - ungrounded) * 100) / aiAnswers),
    };

    // ── ISSUE-125: knowledge-gap mining ──
    // Which questions the knowledge base fails to answer (INSUFFICIENT_INFO
    // escalations + ungrounded delivered answers), grouped under the shared
    // Arabic-normalization law, ranked by frequency. capped = scan bound hit.
    const knowledgeGaps = await mineKnowledgeGaps(ctx.orgId, start, end);

    // ── ISSUE-123: appointment lifecycle funnel ──
    // Zero-filled in funnel order (REQUESTED → CONFIRMED → COMPLETED, with
    // CANCELLED/REJECTED as exits) so the UI renders a stable funnel; the
    // relation filter mirrors totals.appointments exactly — the five counts
    // always sum to the headline number.
    const APPT_FUNNEL = ["REQUESTED", "CONFIRMED", "COMPLETED", "CANCELLED", "REJECTED"] as const;
    const apptStatusGroups = await db.appointmentRequest.groupBy({
      by: ["status"],
      where: { orgId: ctx.orgId, createdAt: { gte: start, lte: end }, conversation: { channel: { not: "PLAYGROUND" } } },
      _count: { _all: true },
    });
    const apptCountOf = new Map(apptStatusGroups.map((g) => [g.status, g._count._all]));
    const appointmentsByStatus: AnalyticsOverview["appointmentsByStatus"] = APPT_FUNNEL.map((status) => ({
      status,
      count: apptCountOf.get(status) ?? 0,
    }));

    // ── ISSUE-123: staff activity ──
    // replies = senderType AGENT (customer-visible staff messages; NOTE rows
    // are internal and excluded) in range. assignedOpen is point-in-time
    // workload (not-RESOLVED, currently assigned) — intentionally NOT
    // range-scoped: it answers "what is on this member's plate now".
    const [members, staffMsgRows, assignedGroups] = await Promise.all([
      db.membership.findMany({
        where: { orgId: ctx.orgId },
        select: { userId: true, role: true, user: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
      }),
      db.$queryRawUnsafe<{ uid: string | null; n: number | bigint; convs: number | bigint }[]>(
        `SELECT m."senderRef" AS uid, COUNT(*) AS n, COUNT(DISTINCT m."conversationId") AS convs
         FROM "Message" m JOIN "Conversation" c ON c."id" = m."conversationId"
         WHERE m."orgId" = ? AND c."channel" != 'PLAYGROUND' AND m."senderType" = 'AGENT'
           AND m."createdAt" >= ? AND m."createdAt" <= ?
         GROUP BY m."senderRef"`,
        ctx.orgId, start, end,
      ),
      db.conversation.groupBy({
        by: ["assignedUserId"],
        where: { orgId: ctx.orgId, channel: { not: "PLAYGROUND" }, status: { not: "RESOLVED" }, assignedUserId: { not: null } },
        _count: { _all: true },
      }),
    ]);
    const staffMsgOf = new Map(
      staffMsgRows.filter((r) => r.uid).map((r) => [r.uid as string, { n: Number(r.n), convs: Number(r.convs) }]),
    );
    const assignedOf = new Map(
      assignedGroups.filter((g) => g.assignedUserId).map((g) => [g.assignedUserId as string, g._count._all]),
    );
    const staff: AnalyticsOverview["staff"] = members
      .map((m) => {
        const act = staffMsgOf.get(m.userId);
        return {
          userId: m.userId,
          name: m.user.name,
          role: m.role,
          replies: act?.n ?? 0,
          conversations: act?.convs ?? 0,
          assignedOpen: assignedOf.get(m.userId) ?? 0,
        };
      })
      .sort((a, b) => b.replies - a.replies || a.name.localeCompare(b.name));

    // ── Product journey funnel (ISSUE-110 phase 7) ──
    // Lifetime (not range-scoped) — this is the org's setup/growth progress,
    // not a period metric. One grouped query over the org's funnel events;
    // missing event = step not reached (null timestamp).
    const journeyEvents = await db.analyticsEvent.groupBy({
      by: ["eventType"],
      where: { orgId: ctx.orgId, eventType: { in: JOURNEY_EVENT_TYPES } },
      _min: { occurredAt: true },
    });
    const journeyAt = (t: string) =>
      journeyEvents.find((e) => e.eventType === t)?._min?.occurredAt?.toISOString() ?? null;
    const journey = {
      signupCompleted: journeyAt("signup_completed"),
      firstSourceAdded: journeyAt("first_source_added"),
      firstGroundedAnswer: journeyAt("first_grounded_answer"),
      agentPublished: journeyAt("agent_published"),
      firstLiveConversation: journeyAt("first_live_conversation"),
      upgradeCompleted: journeyAt("upgrade_completed"),
    };

    const overview: AnalyticsOverview = {
      range: { key: key as AnalyticsOverview["range"]["key"], from: sp.get("from") ?? undefined, to: sp.get("to") ?? undefined },
      totals: {
        conversations: convs, messages, aiHandled, escalations, resolved, leads, appointments,
        resolutionRate,
        inputTokens: usage.inputTokens, outputTokens: usage.outputTokens,
        providerCost: usage.providerCost, billableUnits: usage.billableUnits,
      },
      series, byChannel, leadsByStatus, agents: agentRows,
      usage,
      csat, topics, unanswered, journey,
      responseTime, groundedAnswers, appointmentsByStatus, staff,
      knowledgeGaps,
    };
    return jsonOk(overview);
  } catch (e) {
    return handleApiError(e);
  }
}
