import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError, parseBody } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { audit } from "@/lib/server/audit";
import { API_ERROR_CODES } from "@/lib/types";

// ISSUE-127 C2 — canned response management. Reads live in /api/canned-responses
// (VIEWER); this route only mutates, gated at SUPPORT_AGENT — the acting role
// that can reply (mirrors how labels/notes gate writes above VIEWER).

/** Audit actions — raw strings follow the shared AUDIT_ACTIONS naming; they
 *  stay local to keep this task's file boundary (audit.ts is not in C2-b's
 *  owned set). */
const AUDIT_CANNED_UPDATE = "canned_response.update";
const AUDIT_CANNED_DELETE = "canned_response.delete";

const patchSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  body: z.string().trim().min(1).max(2000).optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { id } = await params;
    const data = await parseBody(req, patchSchema);
    if (data.title === undefined && data.body === undefined) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "بيانات الرد الجاهز غير صالحة", 400);
    }

    const row = await db.cannedResponse.findUnique({ where: { id } });
    // Org-scoped existence check — a foreign org's id is an indistinguishable 404.
    if (!row || row.orgId !== ctx.orgId) {
      throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الرد الجاهز غير موجود", 404);
    }

    const updated = await db.cannedResponse.update({ where: { id }, data });
    await audit({
      orgId: ctx.orgId,
      actorRef: ctx.userName,
      action: AUDIT_CANNED_UPDATE,
      resourceRef: id,
      metadata: data,
    });
    return jsonOk(toCannedDTO(updated));
  } catch (e) {
    return handleApiError(e);
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { id } = await params;

    const row = await db.cannedResponse.findUnique({ where: { id } });
    if (!row || row.orgId !== ctx.orgId) {
      throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الرد الجاهز غير موجود", 404);
    }

    await db.cannedResponse.delete({ where: { id } });
    await audit({
      orgId: ctx.orgId,
      actorRef: ctx.userName,
      action: AUDIT_CANNED_DELETE,
      resourceRef: id,
      metadata: { title: row.title },
    });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}

/** ISO-serialized wire shape — mirrors the collection route's serializer. */
function toCannedDTO(r: { id: string; title: string; body: string; createdAt: Date; updatedAt: Date }) {
  return {
    id: r.id,
    title: r.title,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}
