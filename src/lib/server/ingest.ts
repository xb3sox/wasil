import "server-only";
import { db } from "@/lib/db";
import { chunkText, buildEmbedding, hashContent, tokenize } from "./rag";

export interface IngestResult {
  charCount: number;
  chunkCount: number;
  language: "ar" | "en" | "mixed";
}

function detectLang(text: string): "ar" | "en" | "mixed" {
  const ar = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const en = (text.match(/[A-Za-z]/g) ?? []).length;
  if (ar > 20 && en > 50) return "mixed";
  return ar > en ? "ar" : "en";
}

/** Synchronous ingestion pipeline: extract → chunk → embed → index (sandbox scale). */
export async function ingestSource(sourceId: string, rawText: string, meta: { sizeBytes?: number } = {}): Promise<IngestResult> {
  const source = await db.knowledgeSource.findUnique({ where: { id: sourceId } });
  if (!source) throw new Error("source not found");
  await db.knowledgeSource.update({ where: { id: sourceId }, data: { status: "PROCESSING" } });

  try {
    const text = rawText.replace(/\u0000/g, "").trim();
    if (!text || text.length < 10) throw new Error("NO_TEXT");
    if (text.length > 400_000) throw new Error("TOO_LARGE");

    // Idempotent re-processing: clear previous chunks first
    await db.knowledgeChunk.deleteMany({ where: { sourceId } });

    const pieces = chunkText(text);
    if (pieces.length === 0) throw new Error("NO_TEXT");

    await db.$transaction(
      pieces.map((content, idx) => {
        const { vector, terms } = buildEmbedding(content);
        return db.knowledgeChunk.create({
          data: {
            sourceId,
            orgId: source.orgId,
            agentId: source.agentId,
            idx,
            content,
            embedding: JSON.stringify(vector),
            terms,
            hash: hashContent(content),
          },
        });
      }),
    );

    const language = detectLang(text);
    await db.knowledgeSource.update({
      where: { id: sourceId },
      data: {
        status: "READY",
        error: null,
        charCount: text.length,
        sizeBytes: meta.sizeBytes ?? Buffer.byteLength(text),
        language,
        lastProcessedAt: new Date(),
      },
    });
    return { charCount: text.length, chunkCount: pieces.length, language };
  } catch (e) {
    const code = e instanceof Error ? e.message : "UNKNOWN";
    const messages: Record<string, string> = {
      NO_TEXT: "لم نتمكن من استخراج نص قابل للقراءة من هذا المصدر. جرّب ملفًا نصيًا أو الصق المحتوى يدويًا.",
      TOO_LARGE: "حجم المحتوى يتجاوز الحد المسموح (400 ألف حرف). قسّم الملف أو أزل الأجزاء غير المهمة.",
    };
    await db.knowledgeSource.update({
      where: { id: sourceId },
      data: { status: "FAILED", error: messages[code] ?? "فشل المعالجة — أعد المحاولة أو أضف المصدر بصيغة أخرى." },
    });
    throw e;
  }
}

/** Extract text from uploaded file buffers. */
export async function extractFromFile(fileName: string, buf: Buffer, type: string): Promise<string> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf") || type === "PDF") {
    try {
      const { PDFParse } = await import("pdf-parse");
      const parser = new PDFParse({ data: new Uint8Array(buf) });
      try {
        const res = await parser.getText();
        return res.text ?? "";
      } finally {
        await parser.destroy();
      }
    } catch {
      throw new Error("PDF_PARSE_FAILED");
    }
  }
  if (lower.endsWith(".docx") || type === "DOCX") {
    try {
      const mammoth = await import("mammoth");
      const res = await mammoth.extractRawText({ buffer: buf });
      return res.value ?? "";
    } catch {
      throw new Error("DOCX_PARSE_FAILED");
    }
  }
  // txt / md / csv / json / any plain text
  return buf.toString("utf8");
}

/** HTML → readable text with tag stripping. */
export function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<head[\s\S]*?<\/head>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|br)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#\d+;/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const BLOCKED_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^169\.254\./,
  /^0\./,
  /^\[?::1\]?$/,
  /\.local$/i,
  /^metadata\./i,
];

/** SSRF-guarded public page fetch for website ingestion. */
export async function fetchPublicPage(rawUrl: string): Promise<{ title: string; text: string }> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("INVALID_URL");
  }
  if (!/^https?:$/.test(url.protocol)) throw new Error("INVALID_URL");
  if (BLOCKED_HOST_PATTERNS.some((p) => p.test(url.hostname))) throw new Error("BLOCKED_HOST");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      redirect: "follow",
      headers: { "user-agent": "WasilAI-KnowledgeBot/1.0 (+https://wasil.ai)", accept: "text/html,*/*" },
    });
    if (!res.ok) throw new Error(`FETCH_${res.status}`);
    const ct = res.headers.get("content-type") ?? "";
    if (!/text\/html|text\/plain|application\/xhtml/.test(ct)) throw new Error("UNSUPPORTED_CONTENT");
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 2_000_000) throw new Error("TOO_LARGE");
    const html = new TextDecoder("utf-8").decode(buf);
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].trim().slice(0, 200) : url.hostname;
    return { title, text: htmlToText(html) };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "FETCH_FAILED";
    if (msg === "ABORT_ERR" || msg.includes("abort")) throw new Error("FETCH_TIMEOUT");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export function termsPreview(text: string, max = 12): string[] {
  return [...new Set(tokenize(text))].slice(0, max);
}
