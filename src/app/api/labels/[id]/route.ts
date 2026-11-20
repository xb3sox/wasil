import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toLabelDTO } from "@/lib/server/serialize";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { API_ERROR_CODES, LABEL_COLORS } from "@/lib/types";

// ISSUE-122 — label management (AGENT_MANAGER): the taxonomy is shared across
// every agent's inbox, so renaming/deleting it is a management action. Reads
// stay SUPPORT_AGENT via /api/labels; this route only mutates.

const patchSchema = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  color: z.enum(LABEL_COLORS).optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const { id } = await params;
    const parsed = patchSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success || (!parsed.data.name && !parsed.data.color)) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "بيانات التصنيف غير صالحة", 400);
    }

    const label = await db.label.findUnique({ where: { id } });
    if (!label || label.orgId !== ctx.orgId) {
      throw new HttpError(API_ERROR_CODES.NOT_FOUND, "التصنيف غير موجود", 404);
    }

    try {
      const updated = await db.label.update({ where: { id }, data: parsed.data });
      await audit({
        orgId: ctx.orgId,
        actorRef: ctx.userName,
        action: AUDIT_ACTIONS.LABEL_UPDATE,
        resourceRef: id,
        metadata: parsed.data,
      });
      return jsonOk(toLabelDTO(updated));
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") {
        throw new HttpError(API_ERROR_CODES.CONFLICT, "يوجد تصنيف بهذا الاسم بالفعل", 409);
      }
      throw e;
    }
  } catch (e) {
    return handleApiError(e);
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const { id } = await params;

    const label = await db.label.findUnique({ where: { id } });
    if (!label || label.orgId !== ctx.orgId) {
      throw new HttpError(API_ERROR_CODES.NOT_FOUND, "التصنيف غير موجود", 404);
    }

    // Cascade removes every ConversationLabel join row (Prisma relation
    // onDelete: Cascade) — conversations themselves are untouched.
    await db.label.delete({ where: { id } });
    await audit({
      orgId: ctx.orgId,
      actorRef: ctx.userName,
      action: AUDIT_ACTIONS.LABEL_DELETE,
      resourceRef: id,
      metadata: { name: label.name },
    });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
