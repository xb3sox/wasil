import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({
  messageId: z.string().min(1).max(64),
  rating: z.enum(["UP", "DOWN"]),
  note: z.string().max(500).optional(),
});

/**
 * POST /api/conversations/[id]/rate — staff-side CSAT marking (Chatbase
 * helpdesk parity): a support agent can thumbs-up/down any persisted AI reply
 * in the inbox, optionally with a note, e.g. while reviewing quality. Upsert
 * semantics match the public widget rate route (re-voting flips the vote; an
 * omitted note keeps the previous one).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { id } = await params;
    const conv = await db.conversation.findUnique({ where: { id }, select: { id: true, orgId: true } });
    if (!conv || conv.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المحادثة غير موجودة", 404);

    const { messageId, rating, note } = await parseBody(req, schema);

    // Only a persisted AI reply of THIS conversation may be rated.
    const msg = await db.message.findFirst({
      where: { id: messageId, conversationId: conv.id },
      select: { id: true, senderType: true },
    });
    if (!msg || msg.senderType !== "AI") {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "لا يمكن تقييم هذا الرد", 400);
    }

    await db.message.update({ where: { id: msg.id }, data: { rating, ratingNote: note } });
    await audit({
      orgId: ctx.orgId,
      actorRef: ctx.userName,
      action: AUDIT_ACTIONS.CONVERSATION_RATE,
      resourceRef: conv.id,
      metadata: { kind: "message_rating", rating, messageId: msg.id },
    });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
