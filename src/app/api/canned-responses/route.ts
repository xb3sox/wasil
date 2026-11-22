import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, parseBody } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { audit } from "@/lib/server/audit";

// ISSUE-127 C2 — org-scoped canned responses (Chatwoot macros pattern): the
// owner's daily time-saver while human-handing a conversation. Role matrix
// mirrors the labels/notes philosophy (ISSUE-122) minus the taxonomy split:
// reading is any org member (VIEWER is read-only), while creating is
// SUPPORT_AGENT — the acting role that can reply. A reply kit is not a
// rendered-everywhere taxonomy, so agents curate it themselves.

/** Audit actions — raw strings follow the shared AUDIT_ACTIONS naming
 *  (label.create & co.); they stay local to keep this task's file boundary
 *  (audit.ts is not in C2-b's owned set). */
const AUDIT_CANNED_CREATE = "canned_response.create";

const createSchema = z.object({
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(2000),
});

export async function GET() {
  try {
    const ctx = await requireAuth("VIEWER");
    const rows = await db.cannedResponse.findMany({
      where: { orgId: ctx.orgId },
      // Oldest first — the picker keeps a stable order across opens.
      orderBy: { createdAt: "asc" },
    });
    return jsonOk({ cannedResponses: rows.map(toCannedDTO) });
  } catch (e) {
    return handleApiError(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { title, body } = await parseBody(req, createSchema);
    const created = await db.cannedResponse.create({ data: { orgId: ctx.orgId, title, body } });
    await audit({
      orgId: ctx.orgId,
      actorRef: ctx.userName,
      action: AUDIT_CANNED_CREATE,
      resourceRef: created.id,
      metadata: { title },
    });
    return jsonOk(toCannedDTO(created), { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}

/** ISO-serialized wire shape — the picker consumes id/title/body only. */
function toCannedDTO(r: { id: string; title: string; body: string; createdAt: Date; updatedAt: Date }) {
  return {
    id: r.id,
    title: r.title,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}
