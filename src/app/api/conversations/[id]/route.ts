import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toConversationDTO } from "@/lib/server/serialize";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { API_ERROR_CODES, PRIORITIES } from "@/lib/types";

// Shared include shape for the detail reads — mirrors the list route so the
// DTO renders identically in both surfaces.
const DETAIL_INCLUDE = {
  agent: { select: { name: true } },
  contact: { select: { id: true, name: true, phone: true, email: true } },
  assignedTo: { select: { id: true, name: true } },
  labels: { include: { label: true }, orderBy: { label: { createdAt: "asc" } } },
  _count: { select: { messages: true } },
} as const;

/** Roles that can be handed a conversation — VIEWER is read-only by the
 *  guard matrix, so assigning to one would strand the thread. */
const ACTING_ROLES = ["OWNER", "ADMIN", "AGENT_MANAGER", "SUPPORT_AGENT"];

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { id } = await params;
    const conv = await db.conversation.findUnique({
      where: { id },
      include: DETAIL_INCLUDE,
    });
    if (!conv || conv.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المحادثة غير موجودة", 404);
    return jsonOk(toConversationDTO(conv));
  } catch (e) {
    return handleApiError(e);
  }
}

// ISSUE-122 — staff triage metadata. One PATCH owns all the fields so the
// details pane needs a single mutation per user action; each applied field
// writes its own audit row (the audit log stays queryable per action).
const patchSchema = z.object({
  priority: z.enum(PRIORITIES).optional(),
  // null = unassign. Shape-validated here; membership is verified below so a
  // foreign-org user id can never be written onto this org's conversation.
  assignedUserId: z.string().min(1).max(64).nullable().optional(),
  // Replace-set semantics: the array IS the new state (idempotent UI toggles).
  labelIds: z.array(z.string().min(1).max(64)).max(10).optional(),
  // ISSUE-127 C2 — pin toggle. pinnedAt is server-derived: stamped on pin,
  // cleared on unpin (the client never supplies a timestamp, so clocks on
  // different clients can't scramble the pinnedAt DESC ordering).
  pinned: z.boolean().optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { id } = await params;
    const parsed = patchSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(API_ERROR_CODES.VALIDATION, "بيانات التحديث غير صالحة", 400);
    const { priority, assignedUserId, labelIds, pinned } = parsed.data;

    const conv = await db.conversation.findUnique({ where: { id } });
    if (!conv || conv.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المحادثة غير موجودة", 404);

    // ── Fields 1–3: priority + assignee + pinned (scalar column updates) ─
    const scalar: { priority?: string; assignedUserId?: string | null; pinned?: boolean; pinnedAt?: Date | null } = {};
    if (priority !== undefined && priority !== conv.priority) scalar.priority = priority;
    // ISSUE-127 C2 — pin/unpin. Re-pinning an already-pinned row is a no-op
    // (the original pinnedAt survives), so ordering never churns on a
    // double-click; unpin clears the stamp so the row returns to its
    // lastMessageAt band on the next list read.
    if (pinned !== undefined && pinned !== conv.pinned) {
      scalar.pinned = pinned;
      scalar.pinnedAt = pinned ? new Date() : null;
    }
    if (assignedUserId !== undefined) {
      if (assignedUserId === null) {
        if (conv.assignedUserId !== null) scalar.assignedUserId = null;
      } else if (assignedUserId !== conv.assignedUserId) {
        // Cross-tenant guard: the assignee must be an acting member of THIS
        // org — a foreign user id is a 400, not a silent write.
        const membership = await db.membership.findFirst({
          where: { orgId: ctx.orgId, userId: assignedUserId, role: { in: ACTING_ROLES } },
          include: { user: { select: { name: true } } },
        });
        if (!membership) {
          throw new HttpError(API_ERROR_CODES.VALIDATION, "العضو المحدد ليس من هذه المؤسسة", 400);
        }
        scalar.assignedUserId = assignedUserId;
      }
    }
    if (Object.keys(scalar).length > 0) {
      await db.conversation.update({ where: { id }, data: scalar });
      if (scalar.priority !== undefined) {
        await audit({
          orgId: ctx.orgId, actorRef: ctx.userName,
          action: AUDIT_ACTIONS.CONVERSATION_PRIORITY_SET, resourceRef: id,
          metadata: { priority: scalar.priority },
        });
      }
      if (scalar.assignedUserId !== undefined) {
        const name = scalar.assignedUserId
          ? (await db.user.findUnique({ where: { id: scalar.assignedUserId }, select: { name: true } }))?.name ?? null
          : null;
        await audit({
          orgId: ctx.orgId, actorRef: ctx.userName,
          action: AUDIT_ACTIONS.CONVERSATION_ASSIGN, resourceRef: id,
          metadata: { assigneeId: scalar.assignedUserId, assigneeName: name },
        });
      }
      // Pin deliberately writes no audit row: it is reversible view state
      // (keep-in-view), not a handling/triage transition like assign or
      // priority — and AUDIT_ACTIONS sits outside this task's file ownership
      // (ISSUE-127 C2; follow-up candidate if compliance wants it).
    }

    // ── Field 4: labels (replace-set join rows) ──────────────────────────
    if (labelIds !== undefined) {
      // Dedupe client input before any comparison (a repeated id would
      // violate the composite PK on re-apply).
      const next = [...new Set(labelIds)];
      const current = await db.conversationLabel.findMany({
        where: { conversationId: id },
        select: { labelId: true },
      });
      const currentIds = new Set(current.map((r) => r.labelId));
      const unchanged =
        next.length === currentIds.size && next.every((lid) => currentIds.has(lid));
      if (!unchanged) {
        // Every requested id must belong to THIS org's taxonomy — a foreign
        // label id is rejected whole (no partial application).
        const valid = next.length
          ? await db.label.count({ where: { orgId: ctx.orgId, id: { in: next } } })
          : 0;
        if (valid !== next.length) {
          throw new HttpError(API_ERROR_CODES.VALIDATION, "أحد التصنيفات المحددة غير موجود", 400);
        }
        // R-1 review F3 (ISSUE-125): a label deleted between the org-count
        // validation above and this insert surfaces as FK P2003 — a clean 400
        // (same copy as the foreign-label path), not a 500. Defense-in-depth;
        // the deterministic foreign-label rejection is test-pinned.
        try {
          await db.$transaction([
            db.conversationLabel.deleteMany({ where: { conversationId: id } }),
            db.conversationLabel.createMany({
              data: next.map((labelId) => ({ conversationId: id, labelId, orgId: ctx.orgId })),
            }),
          ]);
        } catch (err) {
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") {
            throw new HttpError(API_ERROR_CODES.VALIDATION, "أحد التصنيفات المحددة غير موجود", 400);
          }
          throw err;
        }
        const names = next.length
          ? (await db.label.findMany({ where: { id: { in: next } }, select: { name: true } })).map((l) => l.name)
          : [];
        await audit({
          orgId: ctx.orgId, actorRef: ctx.userName,
          action: AUDIT_ACTIONS.CONVERSATION_LABELS_SET, resourceRef: id,
          metadata: { labels: names },
        });
      }
    }

    const fresh = await db.conversation.findUnique({ where: { id }, include: DETAIL_INCLUDE });
    return jsonOk(toConversationDTO(fresh!));
  } catch (e) {
    return handleApiError(e);
  }
}
