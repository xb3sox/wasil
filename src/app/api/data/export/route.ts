import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { db } from "@/lib/db";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";

/** Privacy control: full JSON export of the organization's data (PDPL data-subject workflow). */
export async function GET() {
  try {
    const ctx = await requireAuth("ADMIN");
    const [org, agents, knowledge, conversations, leads, appointments, usage, audits] = await Promise.all([
      db.organization.findUnique({ where: { id: ctx.orgId } }),
      db.agent.findMany({ where: { orgId: ctx.orgId } }),
      db.knowledgeSource.findMany({ where: { orgId: ctx.orgId }, select: { id: true, type: true, title: true, status: true, createdAt: true } }),
      db.conversation.findMany({
        where: { orgId: ctx.orgId },
        include: { messages: { select: { senderType: true, content: true, createdAt: true }, orderBy: { createdAt: "asc" } } },
        orderBy: { createdAt: "desc" },
        take: 1000,
      }),
      db.lead.findMany({ where: { orgId: ctx.orgId } }),
      db.appointmentRequest.findMany({ where: { orgId: ctx.orgId } }),
      db.usageRecord.findMany({ where: { orgId: ctx.orgId }, orderBy: { createdAt: "desc" }, take: 1000 }),
      db.auditEvent.findMany({ where: { orgId: ctx.orgId }, orderBy: { occurredAt: "desc" }, take: 500 }),
    ]);
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.DATA_EXPORT });
    // Contract: the client downloads `res.json` as the export file — serialize
    // here so the file is valid JSON (not the string "undefined").
    const payload = {
      exportedAt: new Date().toISOString(),
      org,
      agents,
      knowledgeSources: knowledge,
      conversations,
      leads,
      appointments,
      usageRecords: usage,
      auditEvents: audits,
      note: "بيانات مساحة عملك كاملة بصيغة JSON — أُنشئت بطلب من صاحب البيانات (سجل تدقيق).",
    };
    return jsonOk({ json: JSON.stringify(payload, null, 2) });
  } catch (e) {
    return handleApiError(e);
  }
}
