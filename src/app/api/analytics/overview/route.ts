import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { riyadhDayKey } from "@/lib/tz";
import { getEntitlements, currentPeriodStart } from "@/lib/server/usage";
import { API_ERROR_CODES } from "@/lib/types";
import type { AnalyticsOverview } from "@/lib/types";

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
  return { start: new Date(now.getTime() - days * 24 * 3600 * 1000), end: now, key: range };
}

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth("VIEWER");
    const sp = req.nextUrl.searchParams;
    const { start, end, key } = rangeToDates(sp.get("range") ?? "7d", sp.get("from") ?? undefined, sp.get("to") ?? undefined);

    const [convs, messages, aiHandled, escalations, resolved, leads, appointments, usageAgg] = await Promise.all([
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
    ]);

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

    const overview: AnalyticsOverview = {
      range: { key: key as AnalyticsOverview["range"]["key"], from: sp.get("from") ?? undefined, to: sp.get("to") ?? undefined },
      totals: {
        conversations: convs, messages, aiHandled, escalations, resolved, leads, appointments,
        inputTokens: usage.inputTokens, outputTokens: usage.outputTokens,
        providerCost: usage.providerCost, billableUnits: usage.billableUnits,
      },
      series, byChannel, leadsByStatus, agents: agentRows,
      usage,
    };
    return jsonOk(overview);
  } catch (e) {
    return handleApiError(e);
  }
}
