import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { ingestSource } from "@/lib/server/ingest";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { toKnowledgeDTO } from "@/lib/server/serialize";
import { API_ERROR_CODES } from "@/lib/types";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const { id } = await params;
    const source = await db.knowledgeSource.findUnique({ where: { id } });
    if (!source || source.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المصدر غير موجود", 404);

    // Re-extract from location when possible (URL), else fail with guidance.
    let text = "";
    if (source.type === "URL" && source.location) {
      const { fetchPublicPage } = await import("@/lib/server/ingest");
      const page = await fetchPublicPage(source.location);
      text = page.text;
    } else if (source.type === "FAQ") {
      // FAQ chunks keep Q/A in content — re-ingest from last known content is not possible without stored text.
      const oldChunks = await db.knowledgeChunk.findMany({ where: { sourceId: id }, orderBy: { idx: "asc" } });
      text = oldChunks.map((c) => c.content).join("\n\n");
    } else {
      const oldChunks = await db.knowledgeChunk.findMany({ where: { sourceId: id }, orderBy: { idx: "asc" } });
      text = oldChunks.map((c) => c.content).join("\n\n");
    }
    if (!text || text.length < 10) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "لا يوجد محتوى مخزن لإعادة المعالجة — أضف المصدر من جديد", 400);
    }

    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.KNOWLEDGE_REPROCESS, resourceRef: id });
    await ingestSource(id, text);
    const fresh = await db.knowledgeSource.findUnique({ where: { id }, include: { _count: { select: { chunks: true } } } });
    return jsonOk(toKnowledgeDTO(fresh!));
  } catch (e) {
    return handleApiError(e);
  }
}
