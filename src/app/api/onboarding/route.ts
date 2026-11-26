import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { db } from "@/lib/db";
import type { OnboardingStep } from "@/lib/types";

/** Onboarding checklist derived from real data — never fabricated.
 *
 * ISSUE-107 P3-1 truth upgrade:
 * - publishWidget split into publishAgent (an ACTIVE agent exists) and
 *   embedWidget (an agent was embedded on an EXTERNAL page — the
 *   embed-ping stamp, not "widget config exists", which is always true).
 * - Agent-scoped steps carry agentId for direct deep links: test/publish
 *   target the earliest DRAFT agent (the one being set up — falls back to
 *   the earliest non-archived); embed targets the sole ACTIVE agent, and
 *   stays null with several ACTIVE agents (a per-agent snippet means one
 *   pick there would be a guess — the org Channels view lets them choose). */
export async function GET() {
  try {
    const ctx = await requireAuth("VIEWER");
    const org = await db.organization.findUnique({ where: { id: ctx.orgId } });
    const [
      agentCount, readyKnowledge, waConnected, memberCount, playgroundConvCount,
      activeAgentCount, embeddedCount, draftAgent, activeAgent, anyAgent,
    ] = await Promise.all([
      db.agent.count({ where: { orgId: ctx.orgId } }),
      db.knowledgeSource.count({ where: { orgId: ctx.orgId, status: "READY" } }),
      db.channelConnection.count({ where: { orgId: ctx.orgId, channelType: "WHATSAPP", status: { in: ["CONNECTED", "PENDING"] } } }),
      db.membership.count({ where: { orgId: ctx.orgId } }),
      db.conversation.count({ where: { orgId: ctx.orgId, channel: "PLAYGROUND" } }),
      db.agent.count({ where: { orgId: ctx.orgId, status: "ACTIVE" } }),
      db.agent.count({ where: { orgId: ctx.orgId, firstEmbeddedAt: { not: null } } }),
      db.agent.findFirst({ where: { orgId: ctx.orgId, status: "DRAFT" }, orderBy: { createdAt: "asc" }, select: { id: true } }),
      db.agent.findFirst({ where: { orgId: ctx.orgId, status: "ACTIVE" }, orderBy: { createdAt: "asc" }, select: { id: true } }),
      db.agent.findFirst({ where: { orgId: ctx.orgId, status: { not: "ARCHIVED" } }, orderBy: { createdAt: "asc" }, select: { id: true } }),
    ]);

    // The setup journey's agent: what you are testing/publishing right now.
    const setupAgentId = draftAgent?.id ?? anyAgent?.id ?? null;
    const steps: OnboardingStep[] = [
      { key: "createAgent", done: agentCount > 0 },
      { key: "addKnowledge", done: readyKnowledge > 0 },
      { key: "testAgent", done: playgroundConvCount > 0, agentId: setupAgentId },
      { key: "publishAgent", done: activeAgentCount > 0, agentId: setupAgentId },
      { key: "embedWidget", done: embeddedCount > 0, agentId: activeAgentCount === 1 ? (activeAgent?.id ?? null) : null },
      { key: "connectWhatsapp", done: waConnected > 0 },
      { key: "inviteTeam", done: memberCount > 1 },
    ];
    return jsonOk({ steps, dismissed: org?.onboardingDismissed ?? false });
  } catch (e) {
    return handleApiError(e);
  }
}
