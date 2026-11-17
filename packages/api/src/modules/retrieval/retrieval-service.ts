import { assertWorkspaceId, rerankInputSchema } from "../core/contracts";
import { createDefaultEmbeddingProvider } from "../knowledge/embeddings";
import { createPgVectorStore } from "../knowledge/vector-store";

import type {
  IEmbeddingProvider,
  IReranker,
  IVectorStore,
  RerankedResult,
  RerankInput,
  VectorSearchResult,
} from "../core/contracts";

export const DEFAULT_RETRIEVAL_LIMIT = 5;
export const DEFAULT_CALIBRATED_THRESHOLD = 0.25;

export function createPassThroughReranker(): IReranker {
  return {
    async rerank(input: RerankInput): Promise<RerankedResult[]> {
      const parsed = rerankInputSchema.parse(input);
      assertWorkspaceId(parsed.workspaceId);

      return parsed.candidates
        .filter((c) => c.initialScore >= 0)
        .sort((a, b) => b.initialScore - a.initialScore)
        .slice(0, parsed.topN)
        .map((c) => ({
          chunkId: c.chunkId,
          relevanceScore: c.initialScore,
          content: c.content,
        }));
    },
  };
}

export interface RetrievalOutput {
  chunks: VectorSearchResult[];
  retrievalMs: number;
  maxDenseScore: number;
}

export async function retrieveWorkspaceChunks(
  input: {
    workspaceId: string;
    agentId: string;
    query: string;
    limit?: number;
    scoreThreshold?: number;
  },
  deps: {
    embedder?: IEmbeddingProvider;
    vectorStore?: IVectorStore;
    reranker?: IReranker;
  } = {},
): Promise<RetrievalOutput> {
  const start = Date.now();
  const workspaceId = assertWorkspaceId(input.workspaceId);
  const embedder = deps.embedder ?? createDefaultEmbeddingProvider();
  const vectorStore = deps.vectorStore ?? createPgVectorStore();
  const reranker = deps.reranker ?? createPassThroughReranker();

  const limit = input.limit ?? DEFAULT_RETRIEVAL_LIMIT;
  const scoreThreshold = input.scoreThreshold ?? DEFAULT_CALIBRATED_THRESHOLD;

  const embedOutput = await embedder.generateEmbeddings({
    workspaceId,
    texts: [input.query],
  });

  const denseVector = embedOutput.embeddings[0]?.embedding ?? [];
  const rawResults = await vectorStore.search({
    workspaceId,
    agentId: input.agentId,
    denseVector,
    queryText: input.query,
    limit,
    scoreThreshold,
  });

  if (rawResults.length === 0) {
    return {
      chunks: [],
      retrievalMs: Date.now() - start,
      maxDenseScore: 0,
    };
  }

  const reranked = await reranker.rerank({
    workspaceId,
    query: input.query,
    candidates: rawResults.map((r) => ({
      chunkId: r.chunkId,
      content: r.content,
      initialScore: r.score,
    })),
    topN: limit,
    minScoreThreshold: 0,
  });

  const byId = new Map(rawResults.map((r) => [r.chunkId, r]));
  const ordered = reranked
    .map((r) => byId.get(r.chunkId))
    .filter((r): r is VectorSearchResult => !!r);

  const maxDenseScore = ordered.reduce(
    (max, item) => Math.max(max, item.denseScore ?? item.score),
    0,
  );

  return {
    chunks: ordered,
    retrievalMs: Date.now() - start,
    maxDenseScore,
  };
}
