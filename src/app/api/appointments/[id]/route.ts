import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toAppointmentDTO } from "@/lib/server/serialize";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({
  status: z.enum(["REQUESTED", "CONFIRMED", "REJECTED", "CANCELLED", "COMPLETED"]).optional(),
  notes: z.string().max(2000).nullable().optional(),
});

const TRANSITIONS: Record<string, string[]> = {
  REQUESTED: ["CONFIRMED", "REJECTED", "CANCELLED"],
  CONFIRMED: ["COMPLETED", "CANCELLED"],
  REJECTED: [],
  CANCELLED: [],
  COMPLETED: [],
};

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { id } = await params;
    const appt = await db.appointmentRequest.findUnique({ where: { id } });
    if (!appt || appt.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "طلب الموعد غير موجود", 404);
    const data = await parseBody(req, schema);
    if (data.status && !TRANSITIONS[appt.status]?.includes(data.status)) {
      throw new HttpError("VALIDATION", `لا يمكن تغيير حالة الطلب من "${appt.status}" إلى "${data.status}"`, 400);
    }
    // Double-booking guard: confirming a slot that another REQUESTED/CONFIRMED
    // request already holds for the same service+date+time would book two
    // customers into one slot. Reject with 409 before the transition.
    if (data.status === "CONFIRMED" && appt.status === "REQUESTED") {
      const clash = await db.appointmentRequest.findFirst({
        where: {
          orgId: ctx.orgId,
          service: appt.service,
          preferredDate: appt.preferredDate,
          preferredTime: appt.preferredTime,
          id: { not: appt.id },
          status: { in: ["REQUESTED", "CONFIRMED"] },
        },
        select: { id: true },
      });
      if (clash) {
        throw new HttpError(
          API_ERROR_CODES.CONFLICT,
          "يوجد موعد آخر لنفس الخدمة في نفس التاريخ والوقت — اختر وقتًا مختلفًا",
          409,
        );
      }
    }
    const updated = await db.appointmentRequest.update({
      where: { id },
      data,
      include: { contact: { select: { name: true } } },
    });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.APPOINTMENT_UPDATE, resourceRef: id, metadata: data as Record<string, unknown> });
    return jsonOk(toAppointmentDTO(updated));
  } catch (e) {
    return handleApiError(e);
  }
}
