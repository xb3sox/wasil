import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";
import { assertAllowedOrigin, widgetCorsHeaders, withCors } from "@/lib/server/agent-utils";
import { API_ERROR_CODES } from "@/lib/types";

const querySchema = z.object({
  conversationId: z.string().min(1).max(64),
  visitorId: z.string().min(8).max(64),
});

/** CORS preflight for cross-site widget embedding. */
export async function OPTIONS(req: NextRequest, { params }: { params: Promise<{ publicId: string }> }) {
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
 * Visitor-side message polling — completes the human-handoff loop on the
 * website widget. Previously staff replies were persisted but unreachable by
 * any widget endpoint, leaving escalated visitors in a silent thread.
 *
 * Privacy: internal NOTEs are NEVER returned (staff-only by contract).
 * Auth: the conversation must belong to this agent's widget surface AND the
 * requesting visitorId — a mismatched pair returns 404 (no existence leak).
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ publicId: string }> }) {
  try {
    const { publicId } = await params;
    const agent = await db.agent.findUnique({ where: { publicId } });
    if (!agent || agent.status !== "ACTIVE") throw new HttpError(API_ERROR_CODES.NOT_FOUND, "embed_invalid", 404);
    assertAllowedOrigin(agent.allowedOrigins, req);
    const cors = widgetCorsHeaders(agent.allowedOrigins, req);

    const rl = rateLimit(`wpoll:${clientIp(req)}`, 60, 60_000);
    if (!rl.ok) {
      return withCors(jsonOk({ code: API_ERROR_CODES.RATE_LIMIT, message: "عدد كبير من الطلبات" }, { status: 429 }), cors);
    }

    const parsed = querySchema.safeParse({
      conversationId: req.nextUrl.searchParams.get("conversationId") ?? "",
      visitorId: req.nextUrl.searchParams.get("visitorId") ?? "",
    });
    if (!parsed.success) throw new HttpError(API_ERROR_CODES.VALIDATION, "معاملات غير صالحة", 400);
    const { conversationId, visitorId } = parsed.data;

    const conv = await db.conversation.findFirst({
      where: { id: conversationId, orgId: agent.orgId, agentId: agent.id, channel: "WIDGET", visitorId },
      select: { id: true, status: true, handlingMode: true },
    });
    if (!conv) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "embed_invalid", 404);

    // Newest 50, returned chronologically; NOTE excluded (internal-only).
    const rows = await db.message.findMany({
      where: { conversationId: conv.id, senderType: { not: "NOTE" } },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, senderType: true, content: true, createdAt: true },
    });
    rows.reverse();

    return withCors(
      jsonOk({
        status: conv.status,
        handlingMode: conv.handlingMode,
        messages: rows.map((m) => ({
          id: m.id,
          senderType: m.senderType,
          content: m.content,
          createdAt: m.createdAt.toISOString(),
        })),
      }),
      cors,
    );
  } catch (e) {
    const { publicId } = await params;
    const agent = await db.agent.findUnique({ where: { publicId }, select: { allowedOrigins: true } }).catch(() => null);
    return withCors(handleApiError(e), widgetCorsHeaders(agent?.allowedOrigins ?? "[]", req));
  }
}
