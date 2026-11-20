import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toLabelDTO } from "@/lib/server/serialize";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { API_ERROR_CODES, LABEL_COLORS } from "@/lib/types";

// ISSUE-122 — org label taxonomy for inbox triage.
// Role matrix: reading the taxonomy (and applying labels) is SUPPORT_AGENT —
// agents triage in the heat of a conversation; managing the shared taxonomy
// (rename/recolor/delete) is AGENT_MANAGER, same split as leads vs. agents.

/** Soft cap on taxonomy size — unbounded orgs would turn the filter row into
 *  an unusable wall of chips; 50 covers real helpdesks (Chatbase ships ~20). */
const MAX_LABELS_PER_ORG = 50;

export async function GET() {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const labels = await db.label.findMany({
      where: { orgId: ctx.orgId },
      orderBy: { createdAt: "asc" },
    });
    return jsonOk({ labels: labels.map(toLabelDTO) });
  } catch (e) {
    return handleApiError(e);
  }
}

const createSchema = z.object({
  name: z.string().trim().min(1).max(40),
  color: z.enum(LABEL_COLORS).default("primary"),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const parsed = createSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "بيانات التصنيف غير صالحة", 400);
    }
    const { name, color } = parsed.data;

    // Entitlement-style guard: the taxonomy is a shared, rendered-everywhere
    // resource — cap it before the unique constraint, with an honest message.
    const count = await db.label.count({ where: { orgId: ctx.orgId } });
    if (count >= MAX_LABELS_PER_ORG) {
      throw new HttpError(API_ERROR_CODES.QUOTA, "وصلت المؤسسة الحد الأقصى من التصنيفات (50)", 429);
    }

    try {
      const label = await db.label.create({ data: { orgId: ctx.orgId, name, color } });
      await audit({
        orgId: ctx.orgId,
        actorRef: ctx.userName,
        action: AUDIT_ACTIONS.LABEL_CREATE,
        resourceRef: label.id,
        metadata: { name, color },
      });
      return jsonOk(toLabelDTO(label), { status: 201 });
    } catch (e) {
      // P2002 = concurrent duplicate name — converge to the honest 409.
      if ((e as { code?: string }).code === "P2002") {
        throw new HttpError(API_ERROR_CODES.CONFLICT, "يوجد تصنيف بهذا الاسم بالفعل", 409);
      }
      throw e;
    }
  } catch (e) {
    return handleApiError(e);
  }
}
