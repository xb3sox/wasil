import { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, parseBody, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { createKnowledgeSource } from "@/lib/server/knowledge";

const schema = z.object({
  title: z.string().min(1).max(200),
  text: z.string().min(10).max(400_000),
  agentId: z.string().max(64).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const data = await parseBody(req, schema);
    const src = await createKnowledgeSource({
      orgId: ctx.orgId, userId: ctx.userId, userName: ctx.userName,
      agentId: data.agentId, type: "TEXT", title: data.title, text: data.text,
    });
    return jsonOk(src, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
