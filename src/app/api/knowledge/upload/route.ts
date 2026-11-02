import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { createKnowledgeSource } from "@/lib/server/knowledge";
import { extractFromFile } from "@/lib/server/ingest";
import { rateLimit } from "@/lib/server/ratelimit";
import { API_ERROR_CODES } from "@/lib/types";
import type { KnowledgeType } from "@/lib/types";

/**
 * File upload knowledge source (restored — the route file was lost, leaving
 * the UI's Upload button 405ing against the [id] dynamic route).
 *
 * Multipart 10 MB dual gate (header + actual bytes), extension allowlist,
 * shared `kadd` rate bucket, parse failures → actionable Arabic messages,
 * then the shared createKnowledgeSource pipeline (quota → audit → ingest).
 */
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED: Record<string, KnowledgeType> = {
  pdf: "PDF",
  docx: "DOCX",
  txt: "TXT",
  md: "MD",
  csv: "CSV",
  json: "JSON",
};

const PARSE_ERRORS: Record<string, string> = {
  PDF_PARSE_FAILED: "تعذر قراءة ملف الـ PDF — قد يكون ممسوحًا ضوئيًا أو محميًا بكلمة مرور.",
  DOCX_PARSE_FAILED: "تعذر قراءة ملف الـ DOCX — تأكد أن الملف غير تالف وأعد المحاولة.",
  NO_TEXT: "لم نتمكن من استخراج نص قابل للقراءة من هذا الملف.",
  TOO_LARGE: "محتوى الملف يتجاوز الحد المسموح بعد الاستخراج (400 ألف حرف).",
};

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const rl = rateLimit(`kadd:${ctx.userId}`, 20, 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من عمليات الإضافة — انتظر قليلًا", 429);

    // Gate 1: cheap header check before touching the stream. A missing
    // content-length (chunked upload) is tolerated — gate 2 catches it.
    const contentLength = Number(req.headers.get("content-length") ?? "0");
    if (contentLength > MAX_BYTES) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "حجم الملف يتجاوز الحد الأقصى (10 ميجابايت)", 413);
    }

    const form = await req.formData().catch(() => null);
    if (!form) throw new HttpError(API_ERROR_CODES.VALIDATION, "طلب غير صالح — استخدم إرسال ملف multipart", 400);
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "الملف مطلوب", 400);
    }

    // Gate 2: actual byte size (cannot be bypassed with chunked encoding).
    if (file.size > MAX_BYTES) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "حجم الملف يتجاوز الحد الأقصى (10 ميجابايت)", 413);
    }

    const ext = (file.name.toLowerCase().split(".").pop() ?? "").trim();
    const type = ALLOWED[ext];
    if (!type) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "صيغة غير مدعومة — الصيغ المدعومة: PDF، DOCX، TXT، MD، CSV، JSON", 415);
    }

    const agentIdRaw = form.get("agentId");
    const agentId = typeof agentIdRaw === "string" && agentIdRaw.trim() && agentIdRaw.length <= 64 ? agentIdRaw.trim() : undefined;

    const buf = Buffer.from(await file.arrayBuffer());
    let text: string;
    try {
      text = await extractFromFile(file.name, buf, type);
    } catch (e) {
      const code = e instanceof Error ? e.message : "UNKNOWN";
      throw new HttpError(API_ERROR_CODES.VALIDATION, PARSE_ERRORS[code] ?? "تعذر استخراج النص من الملف — جرّب صيغة أخرى أو الصق المحتوى يدويًا", 422);
    }
    if (!text || text.trim().length < 10) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "لم يتم العثور على نص كافٍ داخل الملف — جرّب ملفًا نصيًا أو الصق المحتوى يدويًا", 422);
    }

    const title = (file.name.replace(/\.[^.]+$/, "").trim() || file.name).slice(0, 200);
    const src = await createKnowledgeSource({
      orgId: ctx.orgId,
      userId: ctx.userId,
      userName: ctx.userName,
      agentId,
      type,
      title,
      text,
      sizeBytes: file.size,
    });
    return jsonOk(src, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
