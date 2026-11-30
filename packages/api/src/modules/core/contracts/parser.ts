import * as z from "zod";

import { workspaceIdSchema } from "./errors";

export const documentChunkExtractionSchema = z.object({
  content: z.string().min(1),
  pageNumber: z.number().int().positive().optional(),
  heading: z.string().optional(),
  tableMarkdown: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()),
});

export const parseDocumentInputSchema = z.object({
  workspaceId: workspaceIdSchema,
  sourceId: z.string().min(1),
  fileBuffer: z.instanceof(Buffer).optional(),
  storageUrl: z.string().url().optional(),
  contentType: z.string().min(1),
  filename: z.string().min(1),
  maxPages: z.number().int().positive().optional(),
  /** Aborted when the ingestion attempt is abandoned: stop parsing. */
  signal: z.instanceof(AbortSignal).optional(),
});

export const parseDocumentOutputSchema = z.object({
  text: z.string(),
  chunks: z.array(documentChunkExtractionSchema),
  totalPages: z.number().int().nonnegative(),
  extractedTablesCount: z.number().int().nonnegative(),
  contentHash: z.string().min(1),
  executionDurationMs: z.number().nonnegative(),
});

export type DocumentChunkExtraction = z.infer<
  typeof documentChunkExtractionSchema
>;
export type ParseDocumentInput = z.infer<typeof parseDocumentInputSchema>;
export type ParseDocumentOutput = z.infer<typeof parseDocumentOutputSchema>;

export interface IDocumentParser {
  parse(input: ParseDocumentInput): Promise<ParseDocumentOutput>;
  supportsContentType(contentType: string): boolean;
}
