import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";
import { publicAgentData, assertAllowedOrigin } from "@/lib/server/agent-utils";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({ visitorId: z.string().min(8).max(64) });

/** Initializes (or resumes) a visitor session — privacy-conscious, no PII required. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ publicId: string }> }) {
  try {
    const { publicId } = await params;
    const rl = rateLimit(`wsession:${clientIp(req)}`, 10, 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "rate_limited", 429);

    const { visitorId } = await parseBody(req, schema);
    const agent = await db.agent.findUnique({ where: { publicId } });
    if (!agent || agent.status !== "ACTIVE") throw new HttpError(API_ERROR_CODES.NOT_FOUND, "embed_invalid", 404);
    assertAllowedOrigin(agent.allowedOrigins, req);

    let conversation = await db.conversation.findFirst({
      where: { agentId: agent.id, visitorId, channel: "WIDGET" },
      orderBy: { lastMessageAt: "desc" },
    });
    if (!conversation) {
      conversation = await db.conversation.create({
        data: { orgId: agent.orgId, agentId: agent.id, channel: "WIDGET", visitorId, status: "AI_HANDLING", handlingMode: "AI" },
      });
    }
    const pub = publicAgentData(agent);
    return jsonOk({
      conversationId: conversation.id,
      displayName: pub.displayName,
      greeting: pub.welcomeMessage,
      color: pub.color,
      position: pub.position,
      status: conversation.status,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
