import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { extractText, getDocumentProxy } from "unpdf";

import { env as storageEnv } from "@workspace/storage/env";

import {
  assertWorkspaceId,
  parseDocumentInputSchema,
  ParserDecompressionBombError,
  ParserTimeoutError,
  ParserUnsupportedFormatError,
} from "../core/contracts";
import { chunkPages } from "./chunker";

import type {
  IDocumentParser,
  ParseDocumentInput,
  ParseDocumentOutput,
} from "../core/contracts";

const MAX_COMPRESSED_BYTES = 25 * 1024 * 1024;
const MAX_UNCOMPRESSED_TEXT_BYTES = 50 * 1024 * 1024;
const PARSE_TIMEOUT_MS = 60_000;

export function hasPdfMagicBytes(buffer: Buffer): boolean {
  return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === "::1" || normalized === "::") return true;
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
  if (normalized.startsWith("fe80:")) return true;

  const v4 = normalized.startsWith("::ffff:")
    ? normalized.slice(7)
    : normalized;
  const parts = v4.split(".").map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) {
    return false;
  }
  const a = parts[0] ?? 0;
  const b = parts[1] ?? 0;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

export async function assertSafeStorageUrl(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("Invalid storageUrl");
  }

  let allowedS3Origin: string | null = null;
  try {
    allowedS3Origin = new URL(storageEnv.S3_ENDPOINT).origin;
  } catch {
    allowedS3Origin = null;
  }

  if (allowedS3Origin && url.origin === allowedS3Origin) {
    return url;
  }

  if (url.protocol !== "https:") {
    throw new Error("Untrusted storageUrl protocol; HTTPS required");
  }

  const hostname = url.hostname.toLowerCase();
  if (hostname === "localhost" || hostname.endsWith(".local")) {
    throw new Error("Blocked private storageUrl hostname");
  }

  if (isIP(hostname) !== 0) {
    if (isPrivateOrLoopbackIp(hostname)) {
      throw new Error("Blocked private storageUrl IP address");
    }
    return url;
  }

  const resolved = await lookup(hostname, { all: true });
  if (
    resolved.length === 0 ||
    resolved.some((entry) => isPrivateOrLoopbackIp(entry.address))
  ) {
    throw new Error("Blocked storageUrl resolving to private IP address");
  }

  return url;
}

async function readStreamWithLimit(
  res: Response,
  maxBytes: number,
): Promise<Buffer> {
  const contentLength = res.headers.get("content-length");
  if (contentLength) {
    const parsedLen = Number.parseInt(contentLength, 10);
    if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
      throw new ParserDecompressionBombError("File exceeds 25MB limit");
    }
  }

  if (!res.body) {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > maxBytes) {
      throw new ParserDecompressionBombError("File exceeds 25MB limit");
    }
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new ParserDecompressionBombError("File exceeds 25MB limit");
    }
    chunks.push(value);
  }

  return Buffer.concat(chunks, totalBytes);
}

async function loadDocumentBuffer(input: ParseDocumentInput): Promise<Buffer> {
  if (input.fileBuffer) return input.fileBuffer;
  if (input.storageUrl) {
    const safeUrl = await assertSafeStorageUrl(input.storageUrl);
    const res = await fetch(safeUrl, {
      redirect: "error",
      signal: AbortSignal.timeout(PARSE_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch document from storage: ${res.status}`);
    }
    return readStreamWithLimit(res, MAX_COMPRESSED_BYTES);
  }
  throw new Error("Either fileBuffer or storageUrl is required");
}

async function parsePdfWithTimeout(
  buffer: Buffer,
  maxPages?: number,
): Promise<{
  fullText: string;
  totalPages: number;
  pages: Array<{ pageNumber: number; text: string }>;
}> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const task = (async () => {
      const pdf = await getDocumentProxy(new Uint8Array(buffer));
      const { totalPages, text } = await extractText(pdf, {
        mergePages: false,
      });
      const pageTexts = Array.isArray(text) ? text : [String(text)];
      const limited = maxPages ? pageTexts.slice(0, maxPages) : pageTexts;
      const pages = limited.map((pageText, idx) => ({
        pageNumber: idx + 1,
        text: pageText,
      }));
      return {
        fullText: pages.map((p) => p.text).join("\n\n"),
        totalPages,
        pages,
      };
    })();

    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new ParserTimeoutError());
      }, PARSE_TIMEOUT_MS);
    });

    return await Promise.race([task, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function supportsDocumentContentType(contentType: string): boolean {
  return (
    contentType === "application/pdf" ||
    contentType === "text/plain" ||
    contentType === "text/markdown"
  );
}

export function createUnpdfDocumentParser(): IDocumentParser {
  return {
    supportsContentType: supportsDocumentContentType,
    async parse(input: ParseDocumentInput): Promise<ParseDocumentOutput> {
      const start = Date.now();
      const parsed = parseDocumentInputSchema.parse(input);
      assertWorkspaceId(parsed.workspaceId);

      if (!supportsDocumentContentType(parsed.contentType)) {
        throw new ParserUnsupportedFormatError(parsed.contentType);
      }

      const buffer = await loadDocumentBuffer(parsed);
      if (buffer.byteLength > MAX_COMPRESSED_BYTES) {
        throw new ParserDecompressionBombError("File exceeds 25MB limit");
      }

      const contentHash = createHash("sha256").update(buffer).digest("hex");

      if (
        parsed.contentType === "text/plain" ||
        parsed.contentType === "text/markdown"
      ) {
        const text = buffer.toString("utf8");
        if (Buffer.byteLength(text, "utf8") > MAX_UNCOMPRESSED_TEXT_BYTES) {
          throw new ParserDecompressionBombError();
        }
        const chunks = chunkPages([{ pageNumber: 1, text }]);
        return {
          text,
          totalPages: 1,
          extractedTablesCount: 0,
          contentHash,
          executionDurationMs: Date.now() - start,
          chunks: chunks.map((chunk) => ({
            content: chunk.content,
            pageNumber: chunk.pageNumber,
            heading: chunk.heading,
            metadata: {
              chunkIndex: chunk.chunkIndex,
              tokenCount: chunk.tokenCount,
              filename: parsed.filename,
            },
          })),
        };
      }

      if (!hasPdfMagicBytes(buffer)) {
        throw new ParserUnsupportedFormatError("Invalid PDF signature");
      }

      const pdfResult = await parsePdfWithTimeout(buffer, parsed.maxPages);
      const totalBytes = Buffer.byteLength(pdfResult.fullText, "utf8");
      if (totalBytes > MAX_UNCOMPRESSED_TEXT_BYTES) {
        throw new ParserDecompressionBombError();
      }

      const chunks = chunkPages(pdfResult.pages);
      return {
        text: pdfResult.fullText,
        totalPages: pdfResult.totalPages,
        extractedTablesCount: 0,
        contentHash,
        executionDurationMs: Date.now() - start,
        chunks: chunks.map((chunk) => ({
          content: chunk.content,
          pageNumber: chunk.pageNumber,
          heading: chunk.heading,
          metadata: {
            chunkIndex: chunk.chunkIndex,
            tokenCount: chunk.tokenCount,
            filename: parsed.filename,
          },
        })),
      };
    },
  };
}
