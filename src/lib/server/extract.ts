import "server-only";

/**
 * Server-side file text extraction for knowledge sources (ISSUE-015).
 *
 * Supports the same set the client accepts: TXT/MD (utf-8), PDF (unpdf —
 * serverless-safe pdfjs build, no DOM needed) and DOCX (mammoth). Extraction
 * runs BEFORE the source row is created, so a corrupt/unreadable file fails
 * fast with a VALIDATION error and nothing is persisted.
 */

export const FILE_MAX_BYTES = 10 * 1024 * 1024; // 10MB — mirrors the client cap, enforced server-side

export const FILE_EXTENSIONS = ["txt", "md", "pdf", "docx"] as const;
export type FileExtension = (typeof FILE_EXTENSIONS)[number];

const MIME_BY_EXT: Record<FileExtension, string> = {
  txt: "text/plain",
  md: "text/markdown",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export function fileExtensionOf(fileName: string): FileExtension | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  return (FILE_EXTENSIONS as readonly string[]).includes(ext) ? (ext as FileExtension) : null;
}

export function mimeFor(ext: FileExtension): string {
  return MIME_BY_EXT[ext];
}

/** Extract plain text from an uploaded file buffer. Throws Error("UNSUPPORTED")/"EMPTY" — mapped by the route. */
export async function extractFileText(fileName: string, buf: Uint8Array): Promise<string> {
  const ext = fileExtensionOf(fileName);
  if (!ext) throw new Error("UNSUPPORTED");

  if (ext === "txt" || ext === "md") {
    return Buffer.from(buf).toString("utf8");
  }

  if (ext === "pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf"); // lazy: only PDF uploads pay for it
    const doc = await getDocumentProxy(buf);
    const { text } = await extractText(doc, { mergePages: true });
    return text;
  }

  // docx
  const mammoth = await import("mammoth"); // lazy: only DOCX uploads pay for it
  const result = await mammoth.extractRawText({ buffer: Buffer.from(buf) });
  return result.value;
}
