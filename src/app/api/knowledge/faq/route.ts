import { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { createKnowledgeSource } from "@/lib/server/knowledge";
import { rateLimit } from "@/lib/server/ratelimit";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({
  question: z.string().min(2).max(500),
  answer: z.string().min(2).max(4000),
  agentId: z.string().max(64).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const rl = rateLimit(`kadd:${ctx.userId}`, 20, 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من عمليات الإضافة — انتظر قليلًا", 429);
    const data = await parseBody(req, schema);
    const src = await createKnowledgeSource({
      orgId: ctx.orgId, userId: ctx.userId, userName: ctx.userName,
      agentId: data.agentId, type: "FAQ", title: data.question,
      text: `السؤال: ${data.question}\nالجواب: ${data.answer}`,
    });
    return jsonOk(src, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
