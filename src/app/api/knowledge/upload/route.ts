import { NextRequest } from "next/server";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { createKnowledgeSource } from "@/lib/server/knowledge";
import { extractFromFile } from "@/lib/server/ingest";
import { rateLimit } from "@/lib/server/ratelimit";
import { API_ERROR_CODES } from "@/lib/types";

/**
 * File upload ingestion (PDF / DOCX / TXT / MD / CSV / JSON).
 * Multipart endpoint — parseBody's JSON gate deliberately does not apply here,
 * so the guards below (size cap + extension allowlist) are the security boundary.
 */
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const EXT_TO_TYPE: Record<string, "PDF" | "DOCX" | "TXT" | "MD"> = {
  pdf: "PDF",
  docx: "DOCX",
  txt: "TXT",
  md: "MD",
  markdown: "MD",
  csv: "TXT",
  json: "TXT",
};

const SUPPORTED_HINT = "صيغة الملف غير مدعومة — الصيغ المدعومة: PDF، DOCX، TXT، MD، CSV، JSON";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    // Same bucket as text/faq/url adds — one shared "knowledge add" budget.
    const rl = rateLimit(`kadd:${ctx.userId}`, 20, 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من عمليات الإضافة — انتظر قليلًا", 429);

    // Memory-DoS guard before buffering: multipart bodies are bounded by the
    // declared content-length when present (reject early), and by the parsed
    // file size below (authoritative check).
    const contentLength = Number(req.headers.get("content-length") ?? "0");
    if (contentLength > MAX_UPLOAD_BYTES + 64 * 1024) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "حجم الملف يتجاوز الحد المسموح (10 ميجابايت)", 413);
    }

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "طلب رفع غير صالح", 400);
    }

    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "لم يتم إرفاق ملف", 400);
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "حجم الملف يتجاوز الحد المسموح (10 ميجابايت)", 413);
    }

    const name = (file.name || "upload").trim();
    const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
    const type = EXT_TO_TYPE[ext] ?? (file.type === "text/plain" ? "TXT" : null);
    if (!type) throw new HttpError(API_ERROR_CODES.VALIDATION, SUPPORTED_HINT, 415);

    const agentIdRaw = form.get("agentId");
    const agentId = typeof agentIdRaw === "string" && agentIdRaw.trim() ? agentIdRaw.trim().slice(0, 64) : undefined;

    const buf = Buffer.from(await file.arrayBuffer());
    let text: string;
    try {
      text = await extractFromFile(name, buf, type);
    } catch (err) {
      const code = err instanceof Error ? err.message : "PARSE_FAILED";
      const msg =
        code === "PDF_PARSE_FAILED"
          ? "تعذر قراءة ملف PDF — تأكد أنه غير محمي بكلمة مرور وأن نصه قابل للاستخراج"
          : code === "DOCX_PARSE_FAILED"
            ? "تعذر قراءة ملف DOCX — تأكد أن الملف سليم"
            : "تعذر قراءة الملف — جرّب صيغة أخرى أو الصق المحتوى يدويًا";
      throw new HttpError(API_ERROR_CODES.VALIDATION, msg, 400);
    }

    const title = name.replace(/\.[^.]+$/, "").slice(0, 200) || name.slice(0, 200);
    const src = await createKnowledgeSource({
      orgId: ctx.orgId, userId: ctx.userId, userName: ctx.userName,
      agentId, type, title, text, location: name, sizeBytes: file.size,
    });
    return jsonOk(src, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
