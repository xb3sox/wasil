import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toKnowledgeDTO } from "@/lib/server/serialize";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const agentId = req.nextUrl.searchParams.get("agentId") ?? undefined;
    const sources = await db.knowledgeSource.findMany({
      where: { orgId: ctx.orgId, ...(agentId ? { agentId } : {}) },
      include: { _count: { select: { chunks: true } }, agent: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });
    return jsonOk(sources.map((s) => ({ ...toKnowledgeDTO(s), agentName: s.agent?.name ?? null })));
  } catch (e) {
    return handleApiError(e);
  }
}
