import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { db } from "@/lib/db";
import { AUDIT_ACTIONS } from "@/lib/server/audit";
import type { OnboardingStep } from "@/lib/types";

/** Onboarding checklist derived from real data — never fabricated. */
export async function GET() {
  try {
    const ctx = await requireAuth("VIEWER");
    const org = await db.organization.findUnique({ where: { id: ctx.orgId } });
    const [agentCount, readyKnowledge, waConnected, memberCount, playgroundConvCount] = await Promise.all([
      db.agent.count({ where: { orgId: ctx.orgId } }),
      db.knowledgeSource.count({ where: { orgId: ctx.orgId, status: "READY" } }),
      db.channelConnection.count({ where: { orgId: ctx.orgId, channelType: "WHATSAPP", status: { in: ["CONNECTED", "PENDING"] } } }),
      db.membership.count({ where: { orgId: ctx.orgId } }),
      db.conversation.count({ where: { orgId: ctx.orgId, channel: "PLAYGROUND" } }),
    ]);

    const steps: OnboardingStep[] = [
      { key: "createAgent", done: agentCount > 0 },
      { key: "addKnowledge", done: readyKnowledge > 0 },
      { key: "testAgent", done: playgroundConvCount > 0 },
      { key: "publishWidget", done: agentCount > 0 && (await db.agent.count({ where: { orgId: ctx.orgId, status: "ACTIVE" } })) > 0 },
      { key: "connectWhatsapp", done: waConnected > 0 },
      { key: "inviteTeam", done: memberCount > 1 },
    ];
    return jsonOk({ steps, dismissed: org?.onboardingDismissed ?? false });
  } catch (e) {
    return handleApiError(e);
  }
}
