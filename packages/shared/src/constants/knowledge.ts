/**
 * What the knowledge API accepts. The router validates against these and the
 * web app checks files with the same values, so a file the UI lets through is
 * never rejected for its type or size.
 */
export const KNOWLEDGE_MAX_FILE_BYTES = 25 * 1024 * 1024;

/** Pasted text, Q&A JSON and any other inline content, in characters. */
export const KNOWLEDGE_MAX_INLINE_CHARS = 500_000;

export const KNOWLEDGE_MAX_NAME_CHARS = 255;

export const KNOWLEDGE_UPLOAD_TYPES = [
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
] as const;

export type KnowledgeUploadType = (typeof KNOWLEDGE_UPLOAD_TYPES)[number];

/**
 * File extensions for each upload type. Browsers report a wrong or empty MIME
 * type for .md and .csv (Windows says text/csv files are
 * application/vnd.ms-excel), so the extension decides.
 */
export const KNOWLEDGE_UPLOAD_EXTENSIONS: Record<
  KnowledgeUploadType,
  readonly string[]
> = {
  "application/pdf": [".pdf"],
  "text/plain": [".txt"],
  "text/markdown": [".md", ".markdown"],
  "text/csv": [".csv"],
  "application/json": [".json"],
};
