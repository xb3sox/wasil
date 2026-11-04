import { NextRequest } from "next/server";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { rateLimit } from "@/lib/server/ratelimit";
import { createKnowledgeSource } from "@/lib/server/knowledge";
import { API_ERROR_CODES } from "@/lib/types";

/**
 * File upload → knowledge source. Matches the SourceManager contract
 * (accept=".pdf,.txt,.md,.docx", 10 MB cap). Heavy extractors are loaded
 * dynamically so they never sit on the cold path of other routes.
 * Extraction is TEXT-ONLY: pages are stripped to plain text and ingested via
 * the normal chunking/TF-IDF pipeline in createKnowledgeSource.
 */
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const TEXT_EXTS = new Set(["txt", "md", "csv", "json"]);
const KNOWN_EXTS = new Set([...TEXT_EXTS, "pdf", "docx"]);

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

async function extractText(file: File, ext: string): Promise<string> {
  if (TEXT_EXTS.has(ext)) return file.text();
  if (ext === "pdf") {
    const buf = Buffer.from(await file.arrayBuffer());
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: new Uint8Array(buf) });
    try {
      const out = await parser.getText();
      return out.text ?? "";
    } finally {
      await parser.destroy();
    }
  }
  // docx
  const buf = Buffer.from(await file.arrayBuffer());
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ buffer: buf });
  return value ?? "";
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const rl = rateLimit(`kupload:${ctx.userId}`, 10, 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من عمليات الرفع — انتظر قليلًا", 429);

    // F-08 (audit): formData() materializes the entire multipart body (memory
    // + disk spill) before any check — gate on Content-Length first so
    // oversized uploads are rejected before buffering. +1 MB slack covers
    // multipart boundaries/field headers; the authoritative file.size check
    // below stays unchanged (and catches headerless chunked uploads).
    const contentLength = Number(req.headers.get("content-length") ?? 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_FILE_BYTES + 1_048_576) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "حجم الملف يتجاوز 10 ميجابايت", 413);
    }

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "لم يتم إرسال ملف صالح", 400);
    }
    if (file.size > MAX_FILE_BYTES) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "حجم الملف يتجاوز 10 ميجابايت", 413);
    }
    const ext = extOf(file.name);
    if (!KNOWN_EXTS.has(ext)) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "صيغة غير مدعومة — المدعوم: PDF, TXT, MD, DOCX", 415);
    }

    const text = await extractText(file, ext);
    if (text.trim().length < 10) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "تعذّر استخراج نص كافٍ من الملف — قد يكون ممسوحًا ضوئيًا (صور) أو فارغًا", 422);
    }

    const agentIdRaw = form.get("agentId");
    const agentId = typeof agentIdRaw === "string" && agentIdRaw.length <= 64 ? agentIdRaw : undefined;

    const title = file.name.replace(/\.[^.]+$/, "").slice(0, 200) || "ملف";
    const src = await createKnowledgeSource({
      orgId: ctx.orgId,
      userId: ctx.userId,
      userName: ctx.userName,
      agentId,
      type: "FILE",
      title,
      text,
      sizeBytes: file.size,
    });
    return jsonOk(src, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
