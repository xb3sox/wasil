import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { generateSuggestedReply } from "@/lib/server/summary";
import { API_ERROR_CODES } from "@/lib/types";

/**
 * POST /api/conversations/[id]/suggest-reply — one draft staff reply for a
 * human-owned thread. Nothing is persisted; the draft goes to the composer.
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { id } = await params;
    const conv = await db.conversation.findUnique({
      where: { id },
      include: { agent: { select: { name: true } } },
    });
    if (!conv || conv.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المحادثة غير موجودة", 404);

    // Suggesting a reply only makes sense while a human owns the thread —
    // during AI_HANDLING the AI is already replying, and RESOLVED is closed.
    if (conv.status !== "HUMAN_HANDLING" && conv.status !== "ESCALATED") {
      throw new HttpError(API_ERROR_CODES.CONFLICT, "هذه المحادثة يديرها الذكاء حاليًا", 409);
    }

    const draft = await generateSuggestedReply({
      id: conv.id,
      orgId: conv.orgId,
      agentId: conv.agentId,
      title: conv.title,
      agentName: conv.agent?.name ?? null,
    });
    return jsonOk({ draft });
  } catch (e) {
    return handleApiError(e);
  }
}
