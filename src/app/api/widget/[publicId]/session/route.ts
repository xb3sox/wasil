import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";
import { newToken } from "@/lib/server/auth";
import { publicAgentData, assertAllowedOrigin, widgetCorsHeaders, withCors } from "@/lib/server/agent-utils";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({ visitorId: z.string().min(8).max(64) });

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

/** Initializes (or resumes) a visitor session — privacy-conscious, no PII required. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ publicId: string }> }) {
  try {
    const { publicId } = await params;
    const rl = rateLimit(`wsession:${clientIp(req)}`, 10, 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — انتظر قليلًا", 429);

    const { visitorId } = await parseBody(req, schema);
    const agent = await db.agent.findUnique({ where: { publicId } });
    if (!agent || agent.status !== "ACTIVE") throw new HttpError(API_ERROR_CODES.NOT_FOUND, "embed_invalid", 404);
    assertAllowedOrigin(agent.allowedOrigins, req);
    const cors = widgetCorsHeaders(agent.allowedOrigins, req);

    let conversation = await db.conversation.findFirst({
      where: { agentId: agent.id, visitorId, channel: "WIDGET" },
      orderBy: { lastMessageAt: "desc" },
    });
    if (!conversation) {
      conversation = await db.conversation.create({
        data: { orgId: agent.orgId, agentId: agent.id, channel: "WIDGET", visitorId, sessionToken: newToken(), status: "AI_HANDLING", handlingMode: "AI" },
      });
    } else if (!conversation.sessionToken) {
      // Legacy/pre-token threads: backfill once on resume so polling/send can
      // bind to the server-issued capability instead of visitorId alone.
      conversation = await db.conversation.update({
        where: { id: conversation.id },
        data: { sessionToken: newToken() },
      });
    }
    const pub = publicAgentData(agent);
    return withCors(
      jsonOk({
        conversationId: conversation.id,
        sessionToken: conversation.sessionToken,
        displayName: pub.displayName,
        greeting: pub.welcomeMessage,
        color: pub.color,
        position: pub.position,
        status: conversation.status,
      }),
      cors,
    );
  } catch (e) {
    const { publicId } = await params;
    const agent = await db.agent.findUnique({ where: { publicId }, select: { allowedOrigins: true } }).catch(() => null);
    return withCors(handleApiError(e), widgetCorsHeaders(agent?.allowedOrigins ?? "[]", req));
  }
}
