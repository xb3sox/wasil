import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth, roleAtLeast } from "@/lib/server/guard";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { API_ERROR_CODES } from "@/lib/types";

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("ADMIN");
    const { id } = await params;
    const membership = await db.membership.findUnique({ where: { id } });
    if (!membership || membership.orgId !== ctx.orgId) {
      throw new HttpError(API_ERROR_CODES.NOT_FOUND, "العضو غير موجود", 404);
    }
    if (membership.role === "OWNER") throw new HttpError(API_ERROR_CODES.FORBIDDEN, "لا يمكن إزالة المالك", 403);
    if (membership.userId === ctx.userId) throw new HttpError(API_ERROR_CODES.FORBIDDEN, "لا يمكنك إزالة نفسك", 403);
    // F-17 (audit r5): parity with team/role — ADMIN rows are OWNER-managed on
    // EVERY mutation path, not just role changes. A plain ADMIN deleting a
    // fellow admin's membership is a strictly stronger "touch" than the
    // demotion the role route already refuses ("one admin cannot erase
    // another's oversight").
    if (!roleAtLeast(ctx.role, "OWNER") && membership.role === "ADMIN") {
      throw new HttpError(API_ERROR_CODES.FORBIDDEN, "إزالة المديرين متاحة لمالك المساحة فقط", 403);
    }
    await db.membership.delete({ where: { id } });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.TEAM_REMOVE, resourceRef: id });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
