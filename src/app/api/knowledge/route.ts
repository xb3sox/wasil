import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toKnowledgeDTO } from "@/lib/server/serialize";
import { API_ERROR_CODES } from "@/lib/types";

// Page size + one extra row so `hasMore` can be derived without a count query.
const PAGE_SIZE = 200;

// ARCH-07: the agentId filter previously reached Prisma raw — every other
// list route validates via zod ("zod-everywhere" contract); align it.
const querySchema = z.object({
  agentId: z.string().max(64).regex(/^[a-zA-Z0-9_-]+$/).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const parsed = querySchema.safeParse({ agentId: req.nextUrl.searchParams.get("agentId") ?? undefined });
    if (!parsed.success) throw new HttpError(API_ERROR_CODES.VALIDATION, "معامل بحث غير صالح", 400);
    const agentId = parsed.data.agentId;
    const rows = await db.knowledgeSource.findMany({
      where: { orgId: ctx.orgId, ...(agentId ? { agentId } : {}) },
      include: { _count: { select: { chunks: true } }, agent: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      // Bounded list — a long-lived org with thousands of sources previously
      // streamed them all on every knowledge view load.
      take: PAGE_SIZE + 1,
    });
    // take+1 probe: hasMore without a second COUNT query; slice BEFORE mapping.
    const hasMore = rows.length > PAGE_SIZE;
    const page = rows.slice(0, PAGE_SIZE);
    return jsonOk({ sources: page.map((s) => ({ ...toKnowledgeDTO(s), agentName: s.agent?.name ?? null })), hasMore });
  } catch (e) {
    return handleApiError(e);
  }
}
