import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { getOrgAgent } from "@/lib/server/agent-utils";
import { parseJson } from "@/lib/server/json";
import { API_ERROR_CODES } from "@/lib/types";
import type { AgentDTO } from "@/lib/types";

const versionParamSchema = z.coerce.number().int().positive();

/**
 * GET /api/agents/[id]/versions/[version] — one published snapshot, parsed
 * back into the AgentDTO shape it was minted from (ISSUE-124). The client
 * diffs it against the live agent it already holds — diff logic lives in the
 * pure `src/lib/agent-diff.ts`, tested there, never duplicated here.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; version: string }> }) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const { id, version: raw } = await params;
    const parsed = versionParamSchema.safeParse(raw);
    if (!parsed.success) throw new HttpError(API_ERROR_CODES.VALIDATION, "رقم إصدار غير صالح", 400);
    const agent = await getOrgAgent(ctx.orgId, id);
    if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الوكيل غير موجود", 404);
    const row = await db.agentVersion.findUnique({
      where: { agentId_version: { agentId: id, version: parsed.data } },
    });
    if (!row) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الإصدار غير موجود", 404);
    // Snapshots are internally minted JSON (never user input), but a corrupt
    // row must fail honestly instead of leaking a half-parsed object.
    const snapshot = parseJson<AgentDTO | null>(row.snapshot, null);
    if (!snapshot) throw new HttpError(API_ERROR_CODES.INTERNAL, "لقطة الإصدار تالفة", 500);
    return jsonOk(snapshot);
  } catch (e) {
    return handleApiError(e);
  }
}
