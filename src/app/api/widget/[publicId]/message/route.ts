import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";
import { runChatTurn, sseStream } from "@/lib/server/chat-engine";
import { assertMessageQuota } from "@/lib/server/usage";
import { assertAllowedOrigin } from "@/lib/server/agent-utils";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({
  visitorId: z.string().min(8).max(64),
  conversationId: z.string().max(64).nullish(),
  message: z.string().min(1).max(2000),
});

/** Public widget chat — rate-limited, quota-enforced, tenant-isolated, SSE streaming. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ publicId: string }> }) {
  try {
    const { publicId } = await params;
    const { visitorId, conversationId, message } = await parseBody(req, schema);

    const rl = rateLimit(`wmsg:${clientIp(req)}`, 30, 5 * 60_000); // IP-only key: visitorId is client-controlled
    if (!rl.ok) {
      return jsonOk(
        { code: API_ERROR_CODES.RATE_LIMIT, message: "عدد كبير من الرسائل — انتظر قليلًا ثم أعد المحاولة." },
        { status: 429 },
      );
    }

    const agent = await db.agent.findUnique({ where: { publicId } });
    if (!agent || agent.status !== "ACTIVE") throw new HttpError(API_ERROR_CODES.NOT_FOUND, "embed_invalid", 404);
    assertAllowedOrigin(agent.allowedOrigins, req);

    await assertMessageQuota(agent.orgId);

    // Visitor binding: a supplied conversationId may only be reused by the same
    // visitor AND only within this agent's own widget conversations — never a
    // same-org conversation of another agent, and never a WhatsApp thread
    // (visitorId is null there, which would make the visitor check vacuous).
    let activeConversationId = conversationId ?? null;
    if (activeConversationId) {
      const conv = await db.conversation.findFirst({
        where: { id: activeConversationId, orgId: agent.orgId, agentId: agent.id, channel: "WIDGET" },
      });
      if (!conv || (conv.visitorId && conv.visitorId !== visitorId)) activeConversationId = null;
    }

    const gen = runChatTurn({
      orgId: agent.orgId,
      agentId: agent.id,
      conversationId: activeConversationId,
      visitorId,
      channel: "WIDGET",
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
