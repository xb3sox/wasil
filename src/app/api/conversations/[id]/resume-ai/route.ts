import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toConversationDTO } from "@/lib/server/serialize";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { API_ERROR_CODES } from "@/lib/types";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { id } = await params;
    const conv = await db.conversation.findUnique({ where: { id } });
    if (!conv || conv.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المحادثة غير موجودة", 404);

    // F-07 (audit): mode flip + system notice + inbox bump are one atomic
    // unit — a partial commit would leave the thread flagged AI_HANDLING with
    // a stale "AI paused" transcript (or the reverse).
    await db.$transaction(async (tx) => {
      await tx.conversation.update({ where: { id }, data: { handlingMode: "AI", status: "AI_HANDLING" } });
      await tx.message.create({
        data: {
          conversationId: id, orgId: ctx.orgId, senderType: "SYSTEM",
          content: "استؤنفت الردود الآلية للوكيل الذكي",
        },
      });
      // Match chat-engine behavior: every appended message bumps lastMessageAt,
      // otherwise the inbox (sorted by lastMessageAt) buries the thread.
      await tx.conversation.update({ where: { id }, data: { lastMessageAt: new Date() } });
    });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.CONVERSATION_RESUME_AI, resourceRef: id });

    const fresh = await db.conversation.findUnique({
      where: { id },
      include: {
        agent: { select: { name: true } },
        contact: { select: { id: true, name: true, phone: true, email: true } },
        assignedTo: { select: { id: true, name: true } },
        labels: { include: { label: true }, orderBy: { label: { createdAt: "asc" } } },
        _count: { select: { messages: true } },
      },
    });
    return jsonOk(toConversationDTO(fresh!));
  } catch (e) {
    return handleApiError(e);
  }
}
