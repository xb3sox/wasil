import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";
import { hashToken } from "@/lib/server/auth";
import { runChatTurn, sseStream } from "@/lib/server/chat-engine";
import { assertMessageQuota } from "@/lib/server/usage";
import { assertAllowedOrigin, widgetCorsHeaders, withCors } from "@/lib/server/agent-utils";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({
  visitorId: z.string().min(8).max(64),
  // Server-issued capability token — binds the caller to THIS thread (see
  // messages route). Replaces conversationId+visitorId as the auth pair.
  sessionToken: z.string().min(32).max(64),
  conversationId: z.string().max(64).nullish(),
  message: z.string().min(1).max(2000),
});

/** CORS preflight for cross-site widget embedding. */
export async function OPTIONS(req: NextRequest, { params }: { params: Promise<{ publicId: string }> }) {
  // Contract consistency: a DB hiccup must not turn the preflight into an
  // opaque 500 — degrade to a bodyless 204 (browsers only need the headers).
  try {
    const { publicId } = await params;
    const agent = await db.agent.findUnique({ where: { publicId }, select: { allowedOrigins: true } });
    return new Response(null, {
      status: 204,
      headers: widgetCorsHeaders(agent?.allowedOrigins ?? "[]", req),
    });
  } catch {
    return new Response(null, { status: 204, headers: widgetCorsHeaders("[]", req) });
  }
}

/** Public widget chat — rate-limited, quota-enforced, tenant-isolated, SSE streaming. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ publicId: string }> }) {
  try {
    const { publicId } = await params;
    // Agent + CORS first: every response from this point (including the 429)
    // must carry the allowlist CORS headers or cross-site customers can't read it.
    const agent = await db.agent.findUnique({ where: { publicId } });
    if (!agent || agent.status !== "ACTIVE") throw new HttpError(API_ERROR_CODES.NOT_FOUND, "embed_invalid", 404);
    assertAllowedOrigin(agent.allowedOrigins, req);
    const cors = widgetCorsHeaders(agent.allowedOrigins, req);

    // Rate limit BEFORE body parsing — the one fully-public chat endpoint must
    // never buffer unauthenticated bodies for requests it is about to reject.
    const rl = rateLimit(`wmsg:${clientIp(req)}`, 30, 5 * 60_000); // IP-only key: visitorId is client-controlled
    if (!rl.ok) {
      return withCors(
        jsonOk(
          { code: API_ERROR_CODES.RATE_LIMIT, message: "عدد كبير من الرسائل — انتظر قليلًا ثم أعد المحاولة." },
          { status: 429 },
        ),
        cors,
      );
    }

    const { visitorId, sessionToken, conversationId, message } = await parseBody(req, schema);
    await assertMessageQuota(agent.orgId);

    // Visitor binding: a supplied conversationId may only be used with the
    // server-issued sessionToken for it — never a same-org conversation of
    // another agent, and never a WhatsApp thread (sessionTokenHash is null
    // there, which would make the token check vacuous). The visitorId equality
    // check stays as defense-in-depth.
    let activeConversationId: string | null = null;
    if (conversationId) {
      const conv = await db.conversation.findFirst({
        where: { id: conversationId, orgId: agent.orgId, agentId: agent.id, channel: "WIDGET", sessionTokenHash: hashToken(sessionToken) },
      });
      if (conv && (!conv.visitorId || conv.visitorId === visitorId)) activeConversationId = conv.id;
    }

    const gen = runChatTurn({
      orgId: agent.orgId,
      agentId: agent.id,
      conversationId: activeConversationId,
      visitorId,
      sessionToken: activeConversationId ? null : sessionToken, // fallback-create path stamps the capability
      channel: "WIDGET",
      message,
      stream: true,
    });
    return withCors(
      new Response(sseStream(gen), {
        headers: {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive",
        },
      }),
      cors,
    );
  } catch (e) {
    const { publicId } = await params;
    const agent = await db.agent.findUnique({ where: { publicId }, select: { allowedOrigins: true } }).catch(() => null);
    return withCors(handleApiError(e), widgetCorsHeaders(agent?.allowedOrigins ?? "[]", req));
  }
}
