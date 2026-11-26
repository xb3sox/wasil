import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { createKnowledgeSource } from "@/lib/server/knowledge";
import { getStorage } from "@/lib/server/storage";
import { extractFileText, fileExtensionOf, mimeFor, FILE_MAX_BYTES } from "@/lib/server/extract";
import { rateLimit } from "@/lib/server/ratelimit";
import { logWarn } from "@/lib/server/logger";
import { API_ERROR_CODES } from "@/lib/types";

/**
 * POST /api/knowledge/upload — raw file knowledge source (ISSUE-015).
 *
 * multipart/form-data: `file` (TXT/MD/PDF/DOCX, ≤10MB — enforced server-side,
 * the client cap is UX only) + optional `agentId`. Flow: guard → rate limit →
 * validate type/size → extract text (fast-fail on unreadable files) → persist
 * the raw object via the storage interface (local|s3, D42) → create the
 * source row through the shared pipeline (quota → audit → ingest). On quota
 * failure the stored object is removed again — no orphans.
 */

const AR = {
  tooLarge: `حجم الملف يتجاوز الحد المسموح (${FILE_MAX_BYTES / (1024 * 1024)} ميجابايت)`,
  unsupported: "صيغة الملف غير مدعومة — المسموح: TXT، MD، PDF، DOCX",
  unreadable: "لم نتمكن من قراءة الملف أو استخراج نص منه — تأكد أن الملف سليم",
  noFile: "لم يتم إرفاق ملف",
};

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const rl = rateLimit(`kadd:${ctx.userId}`, 20, 60_000); // same bucket as text/faq/url adds
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من عمليات الإضافة — انتظر قليلًا", 429);

    // Cheap pre-parse guard: Content-Length includes multipart framing, so
    // allow a 64KB slack — the exact per-file size check runs after parsing.
    // (Next/undici refuses to parse oversized multipart bodies with a generic
    // "Failed to parse body as FormData" — this turns that into a clean 413.)
    const declared = Number(req.headers.get("content-length") ?? 0);
    if (declared > FILE_MAX_BYTES + 65_536) throw new HttpError(API_ERROR_CODES.VALIDATION, AR.tooLarge, 413);

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new HttpError(API_ERROR_CODES.VALIDATION, AR.tooLarge, 413);
    }
    const file = form.get("file");
    const agentId = form.get("agentId");
    if (!(file instanceof File) || file.size === 0) throw new HttpError(API_ERROR_CODES.VALIDATION, AR.noFile, 400);
    if (typeof agentId !== "string" && agentId !== null) throw new HttpError(API_ERROR_CODES.VALIDATION, "معرّف الوكيل غير صالح", 400);

    // Server-side limits (client cap is UX only): size first, then extension.
    if (file.size > FILE_MAX_BYTES) throw new HttpError(API_ERROR_CODES.VALIDATION, AR.tooLarge, 413);
    const ext = fileExtensionOf(file.name);
    if (!ext) throw new HttpError(API_ERROR_CODES.VALIDATION, AR.unsupported, 415);

    const raw = new Uint8Array(await file.arrayBuffer());
    // Extraction gets a COPY: pdfjs (unpdf) may transfer/detach the buffer it
    // is handed — the original bytes must stay intact for storage.put().
    const extractBuf = raw.slice();

    let text: string;
    try {
      text = await extractFileText(file.name, extractBuf);
    } catch {
      throw new HttpError(API_ERROR_CODES.VALIDATION, AR.unreadable, 400);
    }

    // Object key namespaced by org (D42): knowledge/{orgId}/{uuid}-{safeName}
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80) || `file.${ext}`;
    const key = `knowledge/${ctx.orgId}/${randomUUID()}-${safeName}`;
    const storage = getStorage();
    await storage.put(key, raw, mimeFor(ext));

    try {
      const src = await createKnowledgeSource({
        orgId: ctx.orgId,
        userId: ctx.userId,
        userName: ctx.userName,
        agentId: typeof agentId === "string" && agentId ? agentId : null,
        type: "FILE",
        title: file.name.slice(0, 200),
        location: key, // object key — URL sources keep URLs, files keep keys
        sizeBytes: file.size,
        text,
      });
      return jsonOk(src, { status: 201 });
    } catch (e) {
      // Quota/validation after the object landed — remove it again, no orphans.
      await storage.delete(key).catch((err) => logWarn("[knowledge/upload] orphan object cleanup failed", { key, err: String(err) }));
      throw e;
    }
  } catch (e) {
    return handleApiError(e);
  }
}
