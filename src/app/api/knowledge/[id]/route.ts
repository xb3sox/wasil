import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toKnowledgeDTO } from "@/lib/server/serialize";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { invalidateRagCache } from "@/lib/server/rag";
import { getStorage } from "@/lib/server/storage";
import { logWarn } from "@/lib/server/logger";
import { API_ERROR_CODES } from "@/lib/types";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const { id } = await params;
    const source = await db.knowledgeSource.findUnique({
      where: { id },
      include: { _count: { select: { chunks: true } } },
    });
    if (!source || source.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المصدر غير موجود", 404);
    const chunks = await db.knowledgeChunk.findMany({
      where: { sourceId: id },
      orderBy: { idx: "asc" },
      take: 50,
      select: { id: true, idx: true, content: true },
    });
    return jsonOk({ ...toKnowledgeDTO(source), chunks });
  } catch (e) {
    return handleApiError(e);
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const { id } = await params;
    const source = await db.knowledgeSource.findUnique({ where: { id } });
    if (!source || source.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المصدر غير موجود", 404);
    await db.knowledgeSource.delete({ where: { id } }); // chunks cascade — retrieval excludes deleted sources
    // ISSUE-015: FILE sources own a stored object — remove it after the DB
    // delete (DB-first: a storage hiccup must never keep a deleted source's
    // row alive). Idempotent by contract: a missing object is not an error.
    if (source.type === "FILE" && source.location?.startsWith("knowledge/")) {
      await getStorage().delete(source.location).catch((err) => logWarn("[knowledge] stored-object cleanup failed (ignored)", { id, location: source.location, err: String(err) }));
    }
    invalidateRagCache(ctx.orgId); // PERF-1: chunks cascaded away
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.KNOWLEDGE_DELETE, resourceRef: id, metadata: { title: source.title } });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
