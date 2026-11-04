import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { createKnowledgeSource } from "@/lib/server/knowledge";
import { crawlSite, fetchPublicPage } from "@/lib/server/ingest";
import { rateLimit } from "@/lib/server/ratelimit";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({
  url: z.string().url().max(500),
  agentId: z.string().max(64).optional(),
  // Optional same-origin site crawl — omitted/false keeps the single-page fetch.
  crawl: z.boolean().optional(),
});

const URL_ERRORS: Record<string, string> = {
  INVALID_URL: "الرابط غير صالح — استخدم رابطًا يبدأ بـ https://",
  BLOCKED_HOST: "لا يمكن جلب صفحات من شبكات داخلية أو محلية",
  FETCH_TIMEOUT: "انتهت مهلة جلب الصفحة — جرّب رابطًا آخر",
  UNSUPPORTED_CONTENT: "هذا الرابط لا يعيد صفحة HTML قابلة للقراءة",
  TOO_LARGE: "حجم الصفحة كبير جدًا",
  FETCH_FAILED: "تعذر الوصول للصفحة — تأكد أنها عامة ومتاحة",
};

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    // Outbound fetch per call — cap runaway loops.
    const rl = rateLimit(`kadd:${ctx.userId}`, 20, 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من عمليات الإضافة — انتظر قليلًا", 429);
    const data = await parseBody(req, schema);
    let page: { title: string; text: string; pagesFound: number; pagesFailed: number };
    try {
      if (data.crawl) {
        const res = await crawlSite(data.url);
        page = { title: res.title, text: res.text, pagesFound: res.pages.length, pagesFailed: res.failed };
      } else {
        const single = await fetchPublicPage(data.url);
        page = { ...single, pagesFound: 1, pagesFailed: 0 };
      }
    } catch (err) {
      const code = err instanceof Error ? err.message : "FETCH_FAILED";
      const msg = URL_ERRORS[code] ?? "تعذر جلب الصفحة — تأكد أنها عامة";
      throw new HttpError(API_ERROR_CODES.VALIDATION, msg, 400);
    }
    if (!page.text || page.text.length < 40) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "لم نتمكن من استخراج نص كافٍ من هذه الصفحة", 400);
    }
    const src = await createKnowledgeSource({
      orgId: ctx.orgId, userId: ctx.userId, userName: ctx.userName,
      agentId: data.agentId, type: "URL", title: page.title || data.url,
      text: page.text, location: data.url,
    });
    // Additive fields on top of the source DTO — pre-crawl consumers that read
    // only the source shape keep working untouched.
    return jsonOk({ ...src, pagesFound: page.pagesFound, pagesFailed: page.pagesFailed }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
