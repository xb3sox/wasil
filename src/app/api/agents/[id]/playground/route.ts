import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { getOrgAgent } from "@/lib/server/agent-utils";
import { runChatTurn, sseStream } from "@/lib/server/chat-engine";
import { assertMessageQuota } from "@/lib/server/usage";
import { rateLimit } from "@/lib/server/ratelimit";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({
  message: z.string().min(1).max(4000),
  conversationId: z.string().max(64).nullish(),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { id } = await params;
    const agent = await getOrgAgent(ctx.orgId, id);
    if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الوكيل غير موجود", 404);
    const rl = rateLimit(`pg:${ctx.userId}`, 30, 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من الرسائل — انتظر دقيقة ثم أعد", 429);
    const { message, conversationId } = await parseBody(req, schema);
    await assertMessageQuota(ctx.orgId);

    // Bind the supplied conversation to THIS agent (same rule as the widget
    // route): a playground session started with agent A must never be
    // continued under agent B — mixed history and misattributed usage.
    let activeConversationId = conversationId ?? null;
    if (activeConversationId) {
      const conv = await db.conversation.findFirst({
        where: { id: activeConversationId, orgId: ctx.orgId, agentId: id, channel: "PLAYGROUND" },
        select: { id: true },
      });
      if (!conv) activeConversationId = null; // stale/foreign id → start a fresh thread
    }

    const gen = runChatTurn({
      orgId: ctx.orgId,
      agentId: id,
      conversationId: activeConversationId,
      channel: "PLAYGROUND",
      message,
      stream: true,
    });
    return new Response(sseStream(gen), {
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
