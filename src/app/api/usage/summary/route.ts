import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { getEntitlements, currentPeriodStart } from "@/lib/server/usage";
import { db } from "@/lib/db";
import type { UsageSummary } from "@/lib/types";

export async function GET() {
  try {
    const ctx = await requireAuth("VIEWER");
    const e = await getEntitlements(ctx.orgId);
    const periodStart = currentPeriodStart();
    const agg = await db.usageRecord.aggregate({
      where: { orgId: ctx.orgId, createdAt: { gte: periodStart } },
      _sum: { inputTokens: true, outputTokens: true, providerCost: true, billableUnits: true },
    });
    const out: UsageSummary = {
      usedMessages: e.usedMessages,
      inputTokens: agg._sum.inputTokens ?? 0,
      outputTokens: agg._sum.outputTokens ?? 0,
      providerCost: agg._sum.providerCost ?? 0,
      billableUnits: agg._sum.billableUnits ?? 0,
      limitMessages: e.messagesPerMonth,
      periodStart: periodStart.toISOString(),
      trialEndsAt: e.trialEndsAt,
      trialExpired: e.trialExpired,
    };
    return jsonOk(out);
  } catch (err) {
    return handleApiError(err);
  }
}
