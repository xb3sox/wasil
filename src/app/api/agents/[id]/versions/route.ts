import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { getOrgAgent } from "@/lib/server/agent-utils";
import { API_ERROR_CODES } from "@/lib/types";

/**
 * GET /api/agents/[id]/versions — version history index (ISSUE-124).
 * Summary rows only (version + publishedAt): snapshots themselves can be a
 * few KB of JSON and the list must stay cheap to poll. Same role gate as
 * GET /api/agents/[id] — the history is only meaningful to managers.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const { id } = await params;
    const agent = await getOrgAgent(ctx.orgId, id);
    if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الوكيل غير موجود", 404);
    const rows = await db.agentVersion.findMany({
      where: { agentId: id },
      orderBy: { version: "desc" },
      select: { version: true, publishedAt: true },
    });
    return jsonOk(rows.map((r) => ({ version: r.version, publishedAt: r.publishedAt.toISOString() })));
  } catch (e) {
    return handleApiError(e);
  }
}
