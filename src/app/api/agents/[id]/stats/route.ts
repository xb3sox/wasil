import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { getOrgAgent } from "@/lib/server/agent-utils";
import { API_ERROR_CODES } from "@/lib/types";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const { id } = await params;
    const agent = await getOrgAgent(ctx.orgId, id);
    if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الوكيل غير موجود", 404);

    const since30 = new Date(Date.now() - 30 * 24 * 3600 * 1000);
    // ISSUE-110 phase 1: PLAYGROUND threads are internal tests — agent stats
    // count live traffic only.
    const [convs, msgs, escalations, leads, appointments, readySources, totalSources] = await Promise.all([
      db.conversation.count({ where: { orgId: ctx.orgId, agentId: id, channel: { not: "PLAYGROUND" }, createdAt: { gte: since30 } } }),
      // Count MESSAGES sent in the window (message.createdAt) — filtering on
      // the conversation's createdAt counted every message of new threads
      // (even months later) and missed messages inside older threads.
      db.message.count({ where: { orgId: ctx.orgId, senderType: { in: ["VISITOR", "AI"] }, conversation: { agentId: id, channel: { not: "PLAYGROUND" } }, createdAt: { gte: since30 } } }),
      db.analyticsEvent.count({ where: { orgId: ctx.orgId, agentId: id, eventType: "escalated", occurredAt: { gte: since30 } } }),
      db.lead.count({ where: { orgId: ctx.orgId, source: { not: "PLAYGROUND" }, conversation: { agentId: id }, createdAt: { gte: since30 } } }),
      db.appointmentRequest.count({ where: { orgId: ctx.orgId, conversation: { agentId: id, channel: { not: "PLAYGROUND" } }, createdAt: { gte: since30 } } }),
      db.knowledgeSource.count({ where: { orgId: ctx.orgId, agentId: id, status: "READY" } }),
      db.knowledgeSource.count({ where: { orgId: ctx.orgId, agentId: id } }),
    ]);

    return jsonOk({
      conversations30d: convs,
      messages30d: msgs,
      escalations30d: escalations,
      leads30d: leads,
      appointments30d: appointments,
      coverage: totalSources === 0 ? 0 : readySources / totalSources,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
