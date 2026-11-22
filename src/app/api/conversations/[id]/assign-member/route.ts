import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, parseBody, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toConversationDTO } from "@/lib/server/serialize";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { API_ERROR_CODES } from "@/lib/types";

// P23 Task 1-c — Chatwoot-style assignment with an activity trail.
//
// The ISSUE-122 PATCH /api/conversations/[id] route owns the raw metadata
// fields (priority / assignee / labels) but writes no transcript event; this
// companion route is what the inbox's assign control calls so a handoff is
// VISIBLE in the thread: it updates assignedUserId and emits a SYSTEM message
// in the same transaction (the Marker row pattern, same as takeover/resume).
// Content is deliberately visitor-neutral Arabic — SYSTEM rows also render in
// the visitor widget (established takeover precedent), so the line tells the
// customer a teammate now owns the thread without leaking internal detail.

/** Roles that can be handed a conversation — VIEWER is read-only by the guard
 *  matrix (same list as the PATCH route). */
const ACTING_ROLES = ["OWNER", "ADMIN", "AGENT_MANAGER", "SUPPORT_AGENT"];

const bodySchema = z.object({
  // null = unassign (Chatwoot's "clear assignee").
  assignedUserId: z.string().min(1).max(64).nullable(),
});

// Shared include shape — mirrors the PATCH route so the DTO renders
// identically across every inbox surface.
const DETAIL_INCLUDE = {
  agent: { select: { name: true } },
  contact: { select: { id: true, name: true, phone: true, email: true } },
  assignedTo: { select: { id: true, name: true } },
  labels: { include: { label: true }, orderBy: { label: { createdAt: "asc" } } },
  _count: { select: { messages: true } },
} as const;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { id } = await params;
    const { assignedUserId } = await parseBody(req, bodySchema);

    const conv = await db.conversation.findUnique({ where: { id } });
    if (!conv || conv.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المحادثة غير موجودة", 404);

    // Cross-tenant guard: the assignee must be an acting member of THIS org —
    // a foreign user id is a 400, not a silent write (PATCH-route parity).
    let assigneeName: string | null = null;
    if (assignedUserId !== null) {
      const membership = await db.membership.findFirst({
        where: { orgId: ctx.orgId, userId: assignedUserId, role: { in: ACTING_ROLES } },
        include: { user: { select: { name: true } } },
      });
      if (!membership) {
        throw new HttpError(API_ERROR_CODES.VALIDATION, "العضو المحدد ليس من هذه المؤسسة", 400);
      }
      assigneeName = membership.user.name;
    }

    // No-op guard: re-assigning the same member must not spam a second
    // activity line (same comparison the PATCH route makes). The fresh DTO is
    // still returned so the caller converges on server truth.
    if (assignedUserId !== conv.assignedUserId) {
      // F-07 (audit) parity: the column flip and the activity row must land
      // together — an assignment without its trail (or vice versa) leaves the
      // transcript lying about who owns the thread. lastMessageAt is
      // deliberately NOT bumped: unlike takeover (an urgent "a human joined"
      // signal) an assignment must not reorder the inbox — Chatwoot keeps list
      // order on assignment activity too.
      await db.$transaction([
        db.conversation.update({ where: { id }, data: { assignedUserId } }),
        db.message.create({
          data: {
            conversationId: id,
            orgId: ctx.orgId,
            senderType: "SYSTEM",
            content: assignedUserId ? `أُسندت المحادثة إلى ${assigneeName}` : "تم إلغاء إسناد المحادثة",
          },
        }),
      ]);
      await audit({
        orgId: ctx.orgId,
        actorRef: ctx.userName,
        action: AUDIT_ACTIONS.CONVERSATION_ASSIGN,
        resourceRef: id,
        metadata: { assigneeId: assignedUserId, assigneeName, via: "assign-member" },
      });
    }

    const fresh = await db.conversation.findUnique({ where: { id }, include: DETAIL_INCLUDE });
    return jsonOk(toConversationDTO(fresh!));
  } catch (e) {
    return handleApiError(e);
  }
}
