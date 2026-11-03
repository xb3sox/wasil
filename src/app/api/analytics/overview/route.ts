import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { riyadhDayKey } from "@/lib/tz";
import { getEntitlements, currentPeriodStart } from "@/lib/server/usage";
import { API_ERROR_CODES } from "@/lib/types";
import type { AnalyticsOverview } from "@/lib/types";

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
      db.conversation.count({ where: { orgId: ctx.orgId, createdAt: { gte: start, lte: end } } }),
      db.message.count({ where: { orgId: ctx.orgId, createdAt: { gte: start, lte: end }, senderType: { in: ["VISITOR", "AI"] } } }),
      db.conversation.count({ where: { orgId: ctx.orgId, createdAt: { gte: start, lte: end }, status: { in: ["AI_HANDLING", "RESOLVED", "WAITING", "OPEN"] }, handlingMode: "AI" } }),
      db.analyticsEvent.count({ where: { orgId: ctx.orgId, eventType: "escalated", occurredAt: { gte: start, lte: end } } }),
      db.conversation.count({ where: { orgId: ctx.orgId, createdAt: { gte: start, lte: end }, status: "RESOLVED" } }),
      db.lead.count({ where: { orgId: ctx.orgId, createdAt: { gte: start, lte: end } } }),
      db.appointmentRequest.count({ where: { orgId: ctx.orgId, createdAt: { gte: start, lte: end } } }),
      db.usageRecord.aggregate({
        where: { orgId: ctx.orgId, createdAt: { gte: start, lte: end } },
        _sum: { inputTokens: true, outputTokens: true, providerCost: true, billableUnits: true },
      }),
      // Resolution-rate numerator: RESOLVED threads whose lastMessageAt (the
      // schema has no resolvedAt column; final activity is the closest cheap
      // proxy for the resolution moment) falls in the range.
      db.conversation.count({ where: { orgId: ctx.orgId, status: "RESOLVED", lastMessageAt: { gte: start, lte: end } } }),
    ]);

    // Resolution rate = resolved-in-range ÷ created-in-range × 100, one decimal
    // (×1000 then ÷10 = round the PERCENT to 1 decimal; e.g. 1/97 → 1.0).
    // `convs` is exactly the created-in-range denominator already computed above;
    // null when it is 0 — a fake 0% would mislead a brand-new workspace.
    const resolutionRate = convs === 0 ? null : Math.round((resolvedInRange / convs) * 1000) / 10;

    // Day-bucketed series in Asia/Riyadh
    const convRows = await db.conversation.findMany({
      where: { orgId: ctx.orgId, createdAt: { gte: start, lte: end } },
      select: { createdAt: true },
    });
    const msgs = await db.message.findMany({
      where: { orgId: ctx.orgId, createdAt: { gte: start, lte: end }, senderType: { in: ["VISITOR", "AI"] } },
      select: { createdAt: true },
    });
    const leadRows = await db.lead.findMany({
      where: { orgId: ctx.orgId, createdAt: { gte: start, lte: end } },
      select: { createdAt: true },
    });
    const buckets = new Map<string, { conversations: number; messages: number; leads: number }>();
    const ensure = (k: string) => {
      if (!buckets.has(k)) buckets.set(k, { conversations: 0, messages: 0, leads: 0 });
      return buckets.get(k)!;
    };
    for (const c of convRows) ensure(riyadhDayKey(c.createdAt)).conversations++;
    for (const m of msgs) ensure(riyadhDayKey(m.createdAt)).messages++;
    for (const l of leadRows) ensure(riyadhDayKey(l.createdAt)).leads++;
    const series = [...buckets.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, v]) => ({ day, ...v }));

    const channelGroups = await db.conversation.groupBy({
      by: ["channel"],
      where: { orgId: ctx.orgId, createdAt: { gte: start, lte: end } },
      _count: { _all: true },
    });
    const byChannel = channelGroups.map((g) => ({ channel: g.channel, count: g._count._all }));

    const leadStatus = await db.lead.groupBy({
      by: ["status"],
      where: { orgId: ctx.orgId, createdAt: { gte: start, lte: end } },
      _count: { _all: true },
    });
    const leadsByStatus = leadStatus.map((g) => ({ status: g.status, count: g._count._all }));

    const agents = await db.agent.findMany({
      where: { orgId: ctx.orgId, status: { not: "ARCHIVED" } },
      select: { id: true, name: true },
    });
    const agentRows = await Promise.all(
      agents.map(async (a) => {
        const [convCount, msgCount, escCount, leadCount, readySrc, totalSrc] = await Promise.all([
          db.conversation.count({ where: { orgId: ctx.orgId, agentId: a.id, createdAt: { gte: start, lte: end } } }),
          db.message.count({ where: { orgId: ctx.orgId, conversation: { agentId: a.id }, createdAt: { gte: start, lte: end }, senderType: { in: ["VISITOR", "AI"] } } }),
          db.analyticsEvent.count({ where: { orgId: ctx.orgId, agentId: a.id, eventType: "escalated", occurredAt: { gte: start, lte: end } } }),
          db.lead.count({ where: { orgId: ctx.orgId, conversation: { agentId: a.id }, createdAt: { gte: start, lte: end } } }),
          db.knowledgeSource.count({ where: { orgId: ctx.orgId, agentId: a.id, status: "READY" } }),
          db.knowledgeSource.count({ where: { orgId: ctx.orgId, agentId: a.id } }),
        ]);
        return {
          id: a.id,
          name: a.name,
          conversations: convCount,
          messages: msgCount,
          escalationRate: convCount === 0 ? 0 : escCount / convCount,
          leadRate: convCount === 0 ? 0 : leadCount / convCount,
          coverage: totalSrc === 0 ? 0 : readySrc / totalSrc,
        };
      }),
    );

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
      db.message.count({ where: { orgId: ctx.orgId, senderType: "AI", rating: "UP", createdAt: { gte: start, lte: end } } }),
      db.message.count({ where: { orgId: ctx.orgId, senderType: "AI", rating: "DOWN", createdAt: { gte: start, lte: end } } }),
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
      where: { orgId: ctx.orgId, senderType: "VISITOR", createdAt: { gte: start, lte: end } },
      select: { content: true },
      orderBy: { createdAt: "desc" },
      take: 500,
    });
    const topics = topTopics(visitorMsgs.map((m) => m.content));

    // ── Unanswered: conversations created in range that a human must still own ──
    const [escalatedNow, unresolvedNow] = await Promise.all([
      db.conversation.count({ where: { orgId: ctx.orgId, createdAt: { gte: start, lte: end }, status: "ESCALATED" } }),
      db.conversation.count({ where: { orgId: ctx.orgId, createdAt: { gte: start, lte: end }, status: { not: "RESOLVED" } } }),
    ]);
    const unanswered = { escalations: escalatedNow, unresolved: unresolvedNow };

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
      csat, topics, unanswered,
    };
    return jsonOk(overview);
  } catch (e) {
    return handleApiError(e);
  }
}
