import * as z from "zod";

import { workspaceIdSchema } from "./errors";

export const rerankCandidateSchema = z.object({
  chunkId: z.string().min(1),
  content: z.string(),
  initialScore: z.number(),
});

export const rerankInputSchema = z.object({
  workspaceId: workspaceIdSchema,
  query: z.string().min(1),
  candidates: z.array(rerankCandidateSchema),
  topN: z.number().int().positive(),
  minScoreThreshold: z.number().min(0).max(1),
});

export const rerankedResultSchema = z.object({
  chunkId: z.string().min(1),
  relevanceScore: z.number(),
  content: z.string(),
});

export type RerankCandidate = z.infer<typeof rerankCandidateSchema>;
export type RerankInput = z.infer<typeof rerankInputSchema>;
export type RerankedResult = z.infer<typeof rerankedResultSchema>;

export interface IReranker {
  rerank(input: RerankInput): Promise<RerankedResult[]>;
}
