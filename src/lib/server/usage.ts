import "server-only";
import { db } from "@/lib/db";
import { planOf } from "@/lib/plans";
import { HttpError } from "./http";
import { API_ERROR_CODES } from "@/lib/types";

const RIYADH_TZ = "Asia/Riyadh";

/** Start of the current billing month in Asia/Riyadh (platform default reporting zone). */
export function currentPeriodStart(now = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: RIYADH_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now); // YYYY-MM-DD
  return new Date(`${parts}T00:00:00+03:00`);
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

/** Server-side entitlement enforcement — called before consuming billable AI turns. */
export async function assertMessageQuota(orgId: string) {
  const e = await getEntitlements(orgId);
  if (e.usedMessages >= e.messagesPerMonth) {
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
 * Returns a violation description, or null when the turn may proceed.
 */
export async function chatQuotaViolation(
  orgId: string,
  agentId: string,
): Promise<{ message: string } | null> {
  const e = await getEntitlements(orgId);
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
