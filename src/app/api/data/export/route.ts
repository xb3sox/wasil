import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { rateLimit } from "@/lib/server/ratelimit";
import { db } from "@/lib/db";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { API_ERROR_CODES } from "@/lib/types";

/** Privacy control: full JSON export of the organization's data (PDPL data-subject workflow). */
export async function GET() {
  try {
    const ctx = await requireAuth("ADMIN");
    // Heavy multi-table serialization (1000 conversations × 500 messages) —
    // a compromised/replayed admin session must not be able to hammer it.
    const rl = rateLimit(`export:${ctx.orgId}`, 5, 60 * 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من عمليات التصدير — حاول بعد ساعة", 429);
    const [
      org, members, invites, agents, agentVersions, knowledge, conversations,
      contacts, leads, appointments, usage, analytics, audits, notifications, notifTotal,
      convTotal, usageTotal, auditTotal, analyticsTotal, agentVersionTotal, leadTotal, apptTotal,
    ] = await Promise.all([
      db.organization.findUnique({ where: { id: ctx.orgId } }),
      // PII of the data subject's team — previously missing entirely.
      db.membership.findMany({
        where: { orgId: ctx.orgId },
        select: { role: true, createdAt: true, user: { select: { name: true, email: true } } },
      }),
      db.invite.findMany({
        where: { orgId: ctx.orgId },
        select: { email: true, role: true, status: true, createdAt: true },
      }),
      db.agent.findMany({ where: { orgId: ctx.orgId } }),
      db.agentVersion.findMany({
        where: { agent: { orgId: ctx.orgId } },
        orderBy: { publishedAt: "desc" },
        take: 500,
      }),
      db.knowledgeSource.findMany({
        where: { orgId: ctx.orgId },
        select: { id: true, type: true, title: true, status: true, createdAt: true, chunks: { select: { idx: true, content: true }, orderBy: { idx: "asc" } } },
      }),
      // NOTE (ISSUE-110 phase 7 review): this PDPL data-subject export
      // deliberately includes PLAYGROUND threads — unlike the customer CSV
      // (/api/conversations/export), which is a LIVE-operations view and
      // excludes them. A data-subject export must be COMPLETE (the requester
      // owns everything stored about them); the isolation law governs live
      // CRM/analytics surfaces, not the subject's right to their own data.
      db.conversation.findMany({
        where: { orgId: ctx.orgId },
        include: { messages: { select: { senderType: true, content: true, createdAt: true }, orderBy: { createdAt: "asc" }, take: 500 } },
        orderBy: { createdAt: "desc" },
        take: 1000,
      }),
      // The richest PII table (visitor names/phones/emails/visitorIds) —
      // previously missing entirely from the "full" export.
      db.contact.findMany({ where: { orgId: ctx.orgId } }),
      db.lead.findMany({ where: { orgId: ctx.orgId }, orderBy: { createdAt: "desc" }, take: 5000 }),
      db.appointmentRequest.findMany({ where: { orgId: ctx.orgId }, orderBy: { createdAt: "desc" }, take: 5000 }),
      db.usageRecord.findMany({ where: { orgId: ctx.orgId }, orderBy: { createdAt: "desc" }, take: 1000 }),
      db.analyticsEvent.findMany({ where: { orgId: ctx.orgId }, orderBy: { occurredAt: "desc" }, take: 2000 }),
      db.auditEvent.findMany({ where: { orgId: ctx.orgId }, orderBy: { occurredAt: "desc" }, take: 500 }),
      // ISSUE-029 (D45): notifications embed contact PII (lead name/phone in
      // escalation titles — the same reason retention.ts sweeps them), so a
      // COMPLETE data-subject export must carry them.
      db.notification.findMany({ where: { orgId: ctx.orgId }, orderBy: { createdAt: "desc" }, take: 2000 }),
      db.notification.count({ where: { orgId: ctx.orgId } }),
      db.conversation.count({ where: { orgId: ctx.orgId } }),
      db.usageRecord.count({ where: { orgId: ctx.orgId } }),
      db.auditEvent.count({ where: { orgId: ctx.orgId } }),
      db.analyticsEvent.count({ where: { orgId: ctx.orgId } }),
      db.agentVersion.count({ where: { agent: { orgId: ctx.orgId } } }),
      db.lead.count({ where: { orgId: ctx.orgId } }),
      db.appointmentRequest.count({ where: { orgId: ctx.orgId } }),
    ]);
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.DATA_EXPORT });
    // Contract: the client downloads `res.json` as the export file — serialize
    // here so the file is valid JSON (not the string "undefined").
    const payload = {
      exportedAt: new Date().toISOString(),
      org,
      memberships: members,
      invites,
      agents,
      agentVersions: agentVersions,
      knowledgeSources: knowledge,
      contacts,
      conversations,
      leads,
      appointments,
      usageRecords: usage,
      analyticsEvents: analytics,
      auditEvents: audits,
      notifications,
      // Caps are declared in the payload — a "full" export must not truncate
      // silently (a data-subject request would be answered incompletely).
      truncated: {
        conversations: Math.max(0, convTotal - 1000),
        messagesPerConversation: 500,
        usageRecords: Math.max(0, usageTotal - 1000),
        analyticsEvents: Math.max(0, analyticsTotal - 2000),
        auditEvents: Math.max(0, auditTotal - 500),
        notifications: Math.max(0, notifTotal - 2000),
        agentVersions: Math.max(0, agentVersionTotal - 500),
        leads: Math.max(0, leadTotal - leads.length),
        appointments: Math.max(0, apptTotal - appointments.length),
      },
      note: "بيانات مساحة عملك كاملة بصيغة JSON — أُنشئت بطلب من صاحب البيانات (سجل تدقيق).",
    };
    return jsonOk({ json: JSON.stringify(payload, null, 2) });
  } catch (e) {
    return handleApiError(e);
  }
}
