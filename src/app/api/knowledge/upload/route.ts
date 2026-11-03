import { NextRequest } from "next/server";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { createKnowledgeSource } from "@/lib/server/knowledge";
import { rateLimit } from "@/lib/server/ratelimit";
import { API_ERROR_CODES } from "@/lib/types";

// Mirror of /api/knowledge/text's invariants for the FILE path:
// - only text-like documents (.txt/.md/.csv/.json, mime text/* or application/json)
// - hard 2 MB ceiling (checked on content-length BEFORE buffering, then on the file size)
// - extracted UTF-8 text must satisfy the same 10…400_000 char bounds zod
//   enforces on the text route
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".txt", ".md", ".csv", ".json"] as const;
const MAX_FORM_BYTES = MAX_UPLOAD_BYTES + 128 * 1024; // multipart boundary/padding overhead

function knowledgeTypeFor(fileName: string): "TXT" | "MD" | "CSV" | "JSON" {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".json")) return "JSON";
  if (lower.endsWith(".csv")) return "CSV";
  if (lower.endsWith(".md") || lower.endsWith(".markdown")) return "MD";
  return "TXT";
}

/**
 * POST /api/knowledge/upload — multipart file upload routed through the SAME
 * pipeline as /api/knowledge/text (quota → tenant/agent scoping → ingest),
 * with title derived from the filename. Non-text-like types are rejected with
 * 415 (pdf/docx parse support is a separate ingestion path, not this route).
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const rl = rateLimit(`kadd:${ctx.userId}`, 20, 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من عمليات الإضافة — انتظر قليلًا", 429);

    // Refuse oversized uploads BEFORE buffering the multipart body in memory.
    const contentLength = Number(req.headers.get("content-length") ?? "0");
    if (contentLength > MAX_FORM_BYTES) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "حجم الملف يتجاوز الحد المسموح (2MB)", 413);
    }

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "أرفق ملفًا في حقل file", 400);
    }
    const agentIdRaw = form.get("agentId");
    const agentId = typeof agentIdRaw === "string" && agentIdRaw.trim() ? agentIdRaw.trim().slice(0, 64) : undefined;

    const fileName = (file.name || "upload.txt").slice(0, 200);
    const lower = fileName.toLowerCase();
    const mime = (file.type || "").toLowerCase();
    const extOk = ALLOWED_EXTENSIONS.some((e) => lower.endsWith(e));
    const mimeOk = mime.startsWith("text/") || mime === "application/json";
    if (!extOk && !mimeOk) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "صيغة الملف غير مدعومة — المسموح: txt أو md أو csv أو json", 415);
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "حجم الملف يتجاوز الحد المسموح (2MB)", 413);
    }

    // Extract UTF-8 text (text-like types only — see the extension/mime gate).
    const buf = Buffer.from(await file.arrayBuffer());
    const text = buf.toString("utf8").replace(/\u0000/g, "").trim();
    // Same invariants the text route's zod schema enforces (min(10)/max(400_000)).
    if (text.length < 10) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "لم نتمكن من استخراج نص كافٍ من الملف (10 أحرف على الأقل)", 400);
    }
    if (text.length > 400_000) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "حجم المحتوى يتجاوز الحد المسموح (400 ألف حرف) — قسّم الملف", 400);
    }

    // Title from filename (extension stripped) — same 200-char cap as the text route.
    const title = (fileName.replace(/\.[^.]+$/, "").trim() || fileName).slice(0, 200);

    const src = await createKnowledgeSource({
      orgId: ctx.orgId,
      userId: ctx.userId,
      userName: ctx.userName,
      agentId,
      type: knowledgeTypeFor(fileName),
      title,
      text,
      sizeBytes: buf.byteLength,
    });
    return jsonOk(src, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
