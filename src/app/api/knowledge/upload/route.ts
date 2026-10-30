import { NextRequest } from "next/server";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { getOrgAgent } from "@/lib/server/agent-utils";
import { createKnowledgeSource } from "@/lib/server/knowledge";
import { extractFromFile } from "@/lib/server/ingest";
import { rateLimit } from "@/lib/server/ratelimit";
import { API_ERROR_CODES } from "@/lib/types";

const MAX_SIZE = 10 * 1024 * 1024; // 10MB
const ALLOWED = /\.(txt|md|markdown|csv|pdf|docx|json)$/i;

const FILE_ERRORS: Record<string, string> = {
  PDF_PARSE_FAILED: "تعذر قراءة ملف PDF (قد يكون ممسوحًا ضوئيًا بدون نص). جرّب ملفًا نصيًا أو الصق المحتوى.",
  DOCX_PARSE_FAILED: "تعذر قراءة ملف Word. جرّب حفظه كـ TXT أو PDF نصي.",
  NO_TEXT: "لم نجد نصًا قابلًا للقراءة داخل الملف",
  TOO_LARGE: "محتوى الملف يتجاوز الحد المسموح",
};

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const rl = rateLimit(`upload:${ctx.orgId}`, 20, 5 * 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من عمليات الرفع — انتظر قليلًا ثم أعد المحاولة", 429);
    // formData() spools the whole body into memory before we can check the
    // file size — gate on the request-level length first (10 MB body ceiling).
    const contentLength = Number(req.headers.get("content-length") ?? "0");
    if (contentLength > MAX_SIZE + 64 * 1024) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "حجم الملف يتجاوز 10 ميجابايت", 413);
    }
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(API_ERROR_CODES.VALIDATION, "لم يتم إرفاق ملف", 400);
    if (file.size > MAX_SIZE) throw new HttpError(API_ERROR_CODES.VALIDATION, "حجم الملف يتجاوز 10 ميجابايت", 400);
    if (!ALLOWED.test(file.name)) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "صيغة غير مدعومة — المدعوم: PDF، TXT، MD، DOCX، CSV، JSON", 400);
    }
    // form.get returns string | File | null — only accept a non-empty string id.
    const agentIdRaw = form.get("agentId");
    const agentId = typeof agentIdRaw === "string" && agentIdRaw ? agentIdRaw : undefined;
    if (agentId) {
      // Same tenant check as the other knowledge routes.
      const agent = await getOrgAgent(ctx.orgId, agentId);
      if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الوكيل غير موجود", 404);
    }

    const buf = Buffer.from(await file.arrayBuffer());
    let text = "";
    try {
      text = await extractFromFile(file.name, buf, file.name.toLowerCase().endsWith(".pdf") ? "PDF" : file.name.toLowerCase().endsWith(".docx") ? "DOCX" : "TXT");
    } catch (err) {
      const code = err instanceof Error ? err.message : "PARSE_FAILED";
      throw new HttpError(API_ERROR_CODES.VALIDATION, FILE_ERRORS[code] ?? "تعذر قراءة الملف", 400);
    }

    const type = file.name.toLowerCase().endsWith(".pdf") ? "PDF" : file.name.toLowerCase().endsWith(".docx") ? "DOCX" : file.name.toLowerCase().endsWith(".md") || file.name.toLowerCase().endsWith(".markdown") ? "MD" : "TXT";
    const src = await createKnowledgeSource({
      orgId: ctx.orgId, userId: ctx.userId, userName: ctx.userName,
      agentId, type, title: file.name.replace(/\.[^.]+$/, "").slice(0, 180),
      text, sizeBytes: file.size,
    });
    return jsonOk(src, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
