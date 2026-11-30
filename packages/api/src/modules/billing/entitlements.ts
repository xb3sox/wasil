import { getActivePlan, getPlanEntitlements } from "@workspace/billing";
import { getCustomersWithPurchasesByReferenceId } from "@workspace/billing/server";
import { and, eq, gte, sql } from "@workspace/db";
import {
  agent,
  conversation,
  dataSource,
  message,
  messageAttachment,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

export const QUOTA_EXCEEDED_NOTICE =
  "Monthly message limit reached for your current plan. Please upgrade your workspace plan to continue.";

export interface WorkspaceQuotaUsage {
  agentsCount: number;
  monthlyMessagesUsed: number;
  storageBytesUsed: number;
}

export async function resolveWorkspaceEntitlements(workspaceId: string) {
  const customers = await getCustomersWithPurchasesByReferenceId(workspaceId);
  const plan = getActivePlan(customers);
  const limits = getPlanEntitlements(plan);
  return { plan, limits };
}

/**
 * Messages counted against the monthly limit: every agent message in the
 * workspace (all channels, playground included) this UTC calendar month.
 */
export async function countMonthlyAgentMessages(
  workspaceId: string,
  now: Date = new Date(),
): Promise<number> {
  const monthStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  );
  const [row] = await db
    .select({ count: sql<number>`COUNT(*)::int` })
    .from(message)
    .innerJoin(conversation, eq(conversation.id, message.conversationId))
    .where(
      and(
        eq(conversation.workspaceId, workspaceId),
        eq(message.senderType, "agent"),
        gte(message.createdAt, monthStart),
      ),
    );
  return row?.count ?? 0;
}

/** The monthly AI reply quota as enforced: used this month and the limit. */
export async function getMonthlyMessageQuota(workspaceId: string) {
  const [{ limits }, used] = await Promise.all([
    resolveWorkspaceEntitlements(workspaceId),
    countMonthlyAgentMessages(workspaceId),
  ]);
  return { used, limit: limits.maxMonthlyMessages };
}

export async function getWorkspaceQuotaUsage(
  workspaceId: string,
): Promise<WorkspaceQuotaUsage> {
  const [
    [agentAgg],
    monthlyMessagesUsed,
    [sourceStorageAgg],
    [attachmentStorageAgg],
  ] = await Promise.all([
    db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(agent)
      .where(eq(agent.workspaceId, workspaceId)),
    countMonthlyAgentMessages(workspaceId),
    db
      .select({
        bytes: sql<number>`COALESCE(SUM(CASE WHEN (${dataSource.metadata}->>'sizeBytes') ~ '^[0-9]+$' THEN (${dataSource.metadata}->>'sizeBytes')::bigint ELSE 0 END), 0)::float8`,
      })
      .from(dataSource)
      .where(eq(dataSource.workspaceId, workspaceId)),
    db
      .select({
        bytes: sql<number>`COALESCE(SUM(${messageAttachment.sizeBytes}), 0)::float8`,
      })
      .from(messageAttachment)
      .where(eq(messageAttachment.workspaceId, workspaceId)),
  ]);

  return {
    agentsCount: agentAgg?.count ?? 0,
    monthlyMessagesUsed,
    storageBytesUsed:
      (sourceStorageAgg?.bytes ?? 0) + (attachmentStorageAgg?.bytes ?? 0),
  };
}

export async function checkWorkspaceChatQuota(
  workspaceId: string,
  overrideMonthlyLimit?: number,
) {
  const [{ plan, limits }, usage] = await Promise.all([
    resolveWorkspaceEntitlements(workspaceId),
    getWorkspaceQuotaUsage(workspaceId),
  ]);
  const limit = overrideMonthlyLimit ?? limits.maxMonthlyMessages;
  const allowed = usage.monthlyMessagesUsed < limit;

  return {
    allowed,
    plan,
    used: usage.monthlyMessagesUsed,
    limit,
    notice: QUOTA_EXCEEDED_NOTICE,
  };
}

export async function assertWorkspaceAgentQuota(workspaceId: string) {
  const [{ plan, limits }, usage] = await Promise.all([
    resolveWorkspaceEntitlements(workspaceId),
    getWorkspaceQuotaUsage(workspaceId),
  ]);

  if (usage.agentsCount >= limits.maxAgents) {
    throw new HttpException(HttpStatusCode.PAYMENT_REQUIRED, {
      code: "billing.agent_quota_exceeded",
      message: `Your ${plan} plan allows at most ${limits.maxAgents} agents. Please upgrade to create more.`,
    });
  }
}

export async function assertWorkspaceStorageQuota(
  workspaceId: string,
  additionalBytes: number,
) {
  const [{ plan, limits }, usage] = await Promise.all([
    resolveWorkspaceEntitlements(workspaceId),
    getWorkspaceQuotaUsage(workspaceId),
  ]);

  if (
    usage.storageBytesUsed + Math.max(0, additionalBytes) >
    limits.maxStorageBytes
  ) {
    throw new HttpException(HttpStatusCode.PAYMENT_REQUIRED, {
      code: "billing.storage_quota_exceeded",
      message: `Storage quota exceeded for your ${plan} plan (${limits.maxStorageBytes} bytes). Please upgrade your plan.`,
    });
  }
}
