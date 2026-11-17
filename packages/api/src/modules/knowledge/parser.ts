import { createHash } from "node:crypto";
import { extractText, getDocumentProxy } from "unpdf";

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

export class UnpdfDocumentParser implements IDocumentParser {
  supportsContentType(contentType: string): boolean {
    return (
      contentType === "application/pdf" ||
      contentType === "text/plain" ||
      contentType === "text/markdown"
    );
  }

  async parse(input: ParseDocumentInput): Promise<ParseDocumentOutput> {
    const start = Date.now();
    const parsed = parseDocumentInputSchema.parse(input);
    assertWorkspaceId(parsed.workspaceId);

    if (!this.supportsContentType(parsed.contentType)) {
      throw new ParserUnsupportedFormatError(parsed.contentType);
    }

    const buffer = await this.loadBuffer(parsed);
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

    const pdfResult = await this.parsePdfWithTimeout(buffer, parsed.maxPages);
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
  }

  private async loadBuffer(input: ParseDocumentInput): Promise<Buffer> {
    if (input.fileBuffer) return input.fileBuffer;
    if (input.storageUrl) {
      const res = await fetch(input.storageUrl, {
        signal: AbortSignal.timeout(PARSE_TIMEOUT_MS),
      });
      if (!res.ok) {
        throw new Error(`Failed to fetch document from storage: ${res.status}`);
      }
      return Buffer.from(await res.arrayBuffer());
    }
    throw new Error("Either fileBuffer or storageUrl is required");
  }

  private async parsePdfWithTimeout(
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
}
