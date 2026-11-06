import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";
import { hashToken } from "@/lib/server/auth";
import { assertAllowedOrigin, widgetCorsHeaders, withCors } from "@/lib/server/agent-utils";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({
  conversationId: z.string().min(1).max(64),
  // Server-issued capability token from the session handshake (same pair the
  // messages route requires) — a leaked conversationId alone must not allow
  // tampering with the thread's ratings.
  sessionToken: z.string().min(32).max(64),
  messageId: z.string().min(1).max(64),
  rating: z.enum(["UP", "DOWN"]),
  note: z.string().max(500).optional(),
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

/**
 * Public CSAT endpoint — visitor thumbs (UP/DOWN + optional note) on a
 * specific AI reply from the embedded widget. Re-voting changes the vote;
 * a note is only rewritten when the caller sends one.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ publicId: string }> }) {
  try {
    const { publicId } = await params;
    const rl = rateLimit(`wrate:${clientIp(req)}`, 20, 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — انتظر قليلًا", 429);

    const { conversationId, sessionToken, messageId, rating, note } = await parseBody(req, schema);

    const agent = await db.agent.findUnique({ where: { publicId } });
    if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "embed_invalid", 404);
    assertAllowedOrigin(agent.allowedOrigins, req);
    const cors = widgetCorsHeaders(agent.allowedOrigins, req);

    // Capability pair must hash-match THIS thread on THIS agent — same
    // no-existence-leak contract as the messages poll route (a mismatch is a
    // 404, never a 403, and WhatsApp threads carry no hash so they never match).
    const conv = await db.conversation.findFirst({
      where: {
        id: conversationId,
        orgId: agent.orgId,
        agentId: agent.id,
        sessionTokenHash: hashToken(sessionToken),
      },
      select: { id: true },
    });
    if (!conv) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "embed_invalid", 404);

    // Only a persisted AI reply of that conversation may be rated.
    const msg = await db.message.findFirst({
      where: { id: messageId, conversationId: conv.id },
      select: { id: true, senderType: true },
    });
    if (!msg || msg.senderType !== "AI") {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "لا يمكن تقييم هذا الرد", 400);
    }

    // Upsert semantics: updating the same row flips the vote; an omitted note
    // keeps the previous one (undefined is skipped by Prisma).
    await db.message.update({
      where: { id: msg.id },
      data: { rating, ratingNote: note },
    });

    return withCors(await jsonOk({ ok: true }), cors);
  } catch (e) {
    const { publicId } = await params;
    const agent = await db.agent.findUnique({ where: { publicId }, select: { allowedOrigins: true } }).catch(() => null);
    return withCors(await handleApiError(e), widgetCorsHeaders(agent?.allowedOrigins ?? "[]", req));
  }
}
