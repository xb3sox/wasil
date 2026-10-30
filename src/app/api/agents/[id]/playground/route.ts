import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { getOrgAgent } from "@/lib/server/agent-utils";
import { runChatTurn, sseStream } from "@/lib/server/chat-engine";
import { assertMessageQuota } from "@/lib/server/usage";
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
    const { message, conversationId } = await parseBody(req, schema);
    await assertMessageQuota(ctx.orgId);

    const gen = runChatTurn({
      orgId: ctx.orgId,
      agentId: id,
      conversationId: conversationId ?? null,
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
