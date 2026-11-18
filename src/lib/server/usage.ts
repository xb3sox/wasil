import "server-only";
import { db } from "@/lib/db";
import { planOf } from "@/lib/plans";
import { HttpError } from "./http";
import { emitAnalyticsEvent } from "./analytics-events";
import { API_ERROR_CODES } from "@/lib/types";

const RIYADH_TZ = "Asia/Riyadh";

/** Start of the current billing month (1st, 00:00 +03:00) in Asia/Riyadh (platform default reporting zone). */
export function currentPeriodStart(now = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: RIYADH_TZ,
    year: "numeric",
    month: "2-digit",
  }).format(now); // YYYY-MM
  return new Date(`${parts}-01T00:00:00+03:00`);
}

export interface Entitlements {
  plan: string;
  agents: number;
  members: number;
  messagesPerMonth: number;
  knowledgeSources: number;
  usedMessages: number;
  usedAgents: number;
  usedMembers: number;
  usedSources: number;
  /** TRIAL plan only: when the 14-day trial ends (ISO). Null on paid plans / demo orgs. */
  trialEndsAt: string | null;
  /** True when plan is TRIAL and trialEndsAt has passed — chat turns are blocked. */
  trialExpired: boolean;
}

export async function getEntitlements(orgId: string): Promise<Entitlements> {
  const org = await db.organization.findUnique({ where: { id: orgId } });
  if (!org) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المساحة غير موجودة", 404);
  const plan = planOf(org.plan);
  const periodStart = currentPeriodStart();
  const [usedMessages, usedAgents, usedMembers, usedSources] = await Promise.all([
    db.usageRecord.aggregate({ where: { orgId, createdAt: { gte: periodStart }, operation: "CHAT" }, _sum: { billableUnits: true } }),
    db.agent.count({ where: { orgId, status: { not: "ARCHIVED" } } }),
    db.membership.count({ where: { orgId } }),
    db.knowledgeSource.count({ where: { orgId, status: { not: "FAILED" } } }),
  ]);
  return {
    plan: org.plan,
    agents: plan.agents,
    members: plan.members,
    messagesPerMonth: plan.messagesPerMonth,
    knowledgeSources: plan.knowledgeSources,
    usedMessages: usedMessages._sum.billableUnits ?? 0,
    usedAgents,
    usedMembers,
    usedSources,
    trialEndsAt: org.trialEndsAt?.toISOString() ?? null,
    trialExpired: org.plan === "TRIAL" && !!org.trialEndsAt && org.trialEndsAt.getTime() < Date.now(),
  };
}

/**
 * Server-side entitlement enforcement — called before consuming billable AI turns.
 * NOTE: resolves to void BY CONTRACT (quota.test.ts pins `.resolves.toBeUndefined()`).
 * Callers that also need the entitlements value (PERF-2) use getEntitlements
 * directly and throw the same QUOTA HttpError — see v1/messages route.
 */
export async function assertMessageQuota(orgId: string): Promise<void> {
  const e = await getEntitlements(orgId);
  if (e.usedMessages >= e.messagesPerMonth) {
    // Funnel event (ISSUE-110 phase 7): the 429 quota wall is the classic
    // upgrade moment — record it (limit_reached) before the throw. Only live
    // callers reach this function; playground enforces suspension/trial only.
    await emitAnalyticsEvent({ orgId, eventType: "limit_reached", metadata: { used: e.usedMessages, limit: e.messagesPerMonth } });
    throw new HttpError(
      API_ERROR_CODES.QUOTA,
      "استهلاكت حد رسائل خطتك لهذا الشهر — قم بالترقية للاستمرار.",
      429,
      { used: e.usedMessages, limit: e.messagesPerMonth },
    );
  }
}

/**
 * Engine-level quota guard (defense-in-depth) — enforced inside `runChatTurn`
 * so every entry point (widget, playground, simulator, WhatsApp webhook) is
 * covered even if a route forgets its own pre-check. Enforces both the org
 * plan cap and the optional per-agent monthly cap.
 * `precomputed` (PERF-2): entitlements a caller already loaded for its own
 * pre-check — skips the ~5-query getEntitlements pass; when absent the guard
 * computes them itself (all engine-side callers).
 * Returns a violation description, or null when the turn may proceed.
 */
export async function chatQuotaViolation(
  orgId: string,
  agentId: string,
  precomputed?: Entitlements,
): Promise<{ message: string } | null> {
  const e = precomputed ?? (await getEntitlements(orgId));
  // Platform suspension — engine-level so every AI entry point stops serving
  // the tenant (dashboard access is cut separately in requireAuth).
  const org = await db.organization.findUnique({ where: { id: orgId }, select: { suspendedAt: true } });
  if (org?.suspendedAt) {
    return { message: "هذه المساحة معلّقة من إدارة المنصة — تواصل مع الدعم." };
  }
  // Trial gate — engine-level so every entry point (widget, playground,
  // WhatsApp webhook) is covered. Demo orgs run paid plans and never hit this.
  if (e.trialExpired) {
    return { message: "انتهت الفترة التجريبية المجانية — قم بالترقية لخطة مدفوعة لمتابعة المحادثات." };
  }
  if (e.usedMessages >= e.messagesPerMonth) {
    return { message: "استهلاكت حد رسائل خطتك لهذا الشهر — قم بالترقية للاستمرار." };
  }
  const agent = await db.agent.findUnique({
    where: { id: agentId },
    select: { usageLimitMessages: true },
  });
  const cap = agent?.usageLimitMessages;
  if (cap != null) {
    const agg = await db.usageRecord.aggregate({
      where: { orgId, agentId, operation: "CHAT", createdAt: { gte: currentPeriodStart() } },
      _sum: { billableUnits: true },
    });
    if ((agg._sum.billableUnits ?? 0) >= cap) {
      return { message: "وصل هذا الوكيل حده الشهري من الرسائل — ارفع الحد من إعدادات الوكيل." };
    }
  }
  return null;
}

/**
 * Sandbox (PLAYGROUND) access guard — ISSUE-110 phase 1 isolation.
 * Internal test turns obey workspace suspension and trial expiration (a
 * suspended/expired workspace tests nothing) but NEVER the billable quota:
 * playground turns consume no monthly allowance and write no billing rows.
 * Returns a violation description, or null when the test turn may proceed.
 */
export async function sandboxAccessViolation(orgId: string): Promise<{ message: string } | null> {
  const e = await getEntitlements(orgId);
  // Same suspension gate as chatQuotaViolation — defense-in-depth behind
  // requireAuth (which already cuts dashboard access for suspended orgs).
  const org = await db.organization.findUnique({ where: { id: orgId }, select: { suspendedAt: true } });
  if (org?.suspendedAt) {
    return { message: "هذه المساحة معلّقة من إدارة المنصة — تواصل مع الدعم." };
  }
  if (e.trialExpired) {
    return { message: "انتهت الفترة التجريبية المجانية — قم بالترقية لخطة مدفوعة لمتابعة المحادثات." };
  }
  return null;
}

export async function recordUsage(data: {
  orgId: string;
  agentId?: string | null;
  operation?: "CHAT" | "EMBEDDING" | "INGEST";
  inputTokens?: number;
  outputTokens?: number;
  providerCost?: number;
  billableUnits?: number;
}) {
  await db.usageRecord.create({
    data: {
      orgId: data.orgId,
      agentId: data.agentId ?? null,
      operation: data.operation ?? "CHAT",
      inputTokens: data.inputTokens ?? 0,
      outputTokens: data.outputTokens ?? 0,
      providerCost: data.providerCost ?? 0,
      billableUnits: data.billableUnits ?? 0,
    },
  });
}

// Estimated provider cost (USD per 1M tokens) — conservative internal estimate for transparency UI.
const COST_IN = 0.06;
const COST_OUT = 0.24;
export function estimateCost(inputTokens: number, outputTokens: number): number {
  return Math.round(((inputTokens / 1e6) * COST_IN + (outputTokens / 1e6) * COST_OUT) * 1e6) / 1e6;
}
