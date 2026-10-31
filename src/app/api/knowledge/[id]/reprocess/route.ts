import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { ingestSource, fetchPublicPage } from "@/lib/server/ingest";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { toKnowledgeDTO } from "@/lib/server/serialize";
import { rateLimit } from "@/lib/server/ratelimit";
import { API_ERROR_CODES } from "@/lib/types";

const URL_ERRORS: Record<string, string> = {
  INVALID_URL: "الرابط غير صالح — استخدم رابطًا يبدأ بـ https://",
  BLOCKED_HOST: "لا يمكن جلب صفحات من شبكات داخلية أو محلية",
  FETCH_TIMEOUT: "انتهت مهلة جلب الصفحة — جرّب رابطًا آخر",
  UNSUPPORTED_CONTENT: "هذا الرابط لا يعيد صفحة HTML قابلة للقراءة",
  TOO_LARGE: "حجم الصفحة كبير جدًا",
  TOO_MANY_REDIRECTS: "الصفحة تعيد التوجيه أكثر من اللازم",
  DNS_FAILED: "تعذر الوصول لنطاق الصفحة",
  FETCH_FAILED: "تعذر الوصول للصفحة — تأكد أنها عامة ومتاحة",
};

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    // Reprocess performs the same expensive work as the sibling add routes
    // (outbound fetch for URL sources + full re-ingest) — share their budget.
    const rl = rateLimit(`kadd:${ctx.userId}`, 20, 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من العمليات — انتظر قليلًا", 429);
    const { id } = await params;
    const source = await db.knowledgeSource.findUnique({ where: { id } });
    if (!source || source.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المصدر غير موجود", 404);

    // Re-extract from location when possible (URL), else fail with guidance.
    let text = "";
    if (source.type === "URL" && source.location) {
      // Map fetch failures to the same user-facing messages as /knowledge/url
      // instead of leaking an opaque 500.
      try {
        const page = await fetchPublicPage(source.location);
        text = page.text;
      } catch (err) {
        const code = err instanceof Error ? err.message : "FETCH_FAILED";
        const msg = URL_ERRORS[code] ?? "تعذر جلب الصفحة — تأكد أنها عامة";
        throw new HttpError(API_ERROR_CODES.VALIDATION, msg, 400);
      }
    } else {
      // Stored text is not kept raw — rebuild from chunks. chunkText overlaps
      // consecutive chunks by up to 100 chars, so naive joining would grow the
      // text on every reprocess: strip each chunk's repeated head when it
      // matches the predecessor's tail (trim-tolerant fallback lengths).
      const oldChunks = await db.knowledgeChunk.findMany({ where: { sourceId: id }, orderBy: { idx: "asc" } });
      const parts: string[] = [];
      for (const c of oldChunks) {
        let piece = c.content;
        const prev = parts[parts.length - 1];
        if (prev) {
          for (const n of [100, 80, 60, 40]) {
            if (prev.length >= n && piece.startsWith(prev.slice(-n))) {
              piece = piece.slice(n);
              break;
            }
          }
        }
        parts.push(piece);
      }
      text = parts.join("\n");
    }
    if (!text || text.length < 10) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "لا يوجد محتوى مخزن لإعادة المعالجة — أضف المصدر من جديد", 400);
    }

    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.KNOWLEDGE_REPROCESS, resourceRef: id });
    // Ingest failure already flips the source to FAILED with a readable error —
    // return the fresh DTO (200) instead of leaking the raw exception as a 500.
    try {
      await ingestSource(id, text);
    } catch {
      /* status/error persisted by ingestSource */
    }
    const fresh = await db.knowledgeSource.findUnique({ where: { id }, include: { _count: { select: { chunks: true } } } });
    return jsonOk(toKnowledgeDTO(fresh!));
  } catch (e) {
    return handleApiError(e);
  }
}
