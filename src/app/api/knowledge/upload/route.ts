import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { createKnowledgeSource } from "@/lib/server/knowledge";
import { extractFromFile } from "@/lib/server/ingest";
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
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(API_ERROR_CODES.VALIDATION, "لم يتم إرفاق ملف", 400);
    if (file.size > MAX_SIZE) throw new HttpError(API_ERROR_CODES.VALIDATION, "حجم الملف يتجاوز 10 ميجابايت", 400);
    if (!ALLOWED.test(file.name)) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "صيغة غير مدعومة — المدعوم: PDF، TXT، MD، DOCX، CSV، JSON", 400);
    }
    const agentId = (form.get("agentId") as string | null) || undefined;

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
    void db; // keep import used
    return jsonOk(src, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
