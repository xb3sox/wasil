import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toLeadDTO } from "@/lib/server/serialize";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({
  name: z.string().min(1).max(160).optional(),
  phone: z.string().max(40).nullable().optional(),
  email: z.string().max(200).nullable().optional(),
  interest: z.string().max(500).nullable().optional(),
  status: z.enum(["NEW", "QUALIFIED", "CONTACTED", "CONVERTED", "LOST"]).optional(),
  notes: z.string().max(4000).nullable().optional(),
  // min(1): an empty string would skip the membership guard below and hit a
  // FK constraint as a raw 500 — zod turns it into a clean 400 instead.
  assignedUserId: z.string().min(1).max(64).nullable().optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { id } = await params;
    const lead = await db.lead.findUnique({ where: { id } });
    if (!lead || lead.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "العميل المحتمل غير موجود", 404);
    const data = await parseBody(req, schema);
    if (data.assignedUserId) {
      // Assignee must be an actual member of this organization.
      const member = await db.membership.findUnique({
        where: { userId_orgId: { userId: data.assignedUserId, orgId: ctx.orgId } },
      });
      if (!member) throw new HttpError(API_ERROR_CODES.VALIDATION, "المستخدم غير موجود في هذه المساحة", 400);
    }
    const updated = await db.lead.update({ where: { id }, data, include: { assignedTo: { select: { name: true } } } });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.LEAD_UPDATE, resourceRef: id, metadata: data as Record<string, unknown> });
    return jsonOk(toLeadDTO(updated));
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/leads/[id] — permanent single-lead delete (matches the row-level
// delete action in the leads view). Org scope from session, never from client.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { id } = await params;
    const lead = await db.lead.findUnique({ where: { id } });
    if (!lead || lead.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "العميل المحتمل غير موجود", 404);
    await db.lead.delete({ where: { id } });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.LEAD_DELETE, resourceRef: id, metadata: { name: lead.name } });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
