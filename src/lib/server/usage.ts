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
}

export async function getEntitlements(orgId: string): Promise<Entitlements> {
  const org = await db.organization.findUnique({ where: { id: orgId } });
  if (!org) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "Organization not found", 404);
  const plan = planOf(org.plan);
  const periodStart = currentPeriodStart(org.planActivatedAt ?? undefined) === undefined ? undefined : currentPeriodStart();
  const [usedMessages, usedAgents, usedMembers, usedSources] = await Promise.all([
    db.usageRecord.aggregate({ where: { orgId, createdAt: { gte: periodStart }, operation: "CHAT" }, _sum: { billableUnits: true } }),
    db.agent.count({ where: { orgId, status: { not: "ARCHIVED" } } }),
    db.membership.count({ where: { orgId } }),
    db.knowledgeSource.count({ where: { orgId } }),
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
  };
}

/** Server-side entitlement enforcement — called before consuming billable AI turns. */
export async function assertMessageQuota(orgId: string) {
  const e = await getEntitlements(orgId);
  if (e.usedMessages >= e.messagesPerMonth) {
    throw new HttpError(
      API_ERROR_CODES.QUOTA,
      "Monthly AI message allowance exhausted — upgrade the plan to continue.",
      429,
      { used: e.usedMessages, limit: e.messagesPerMonth },
    );
  }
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
