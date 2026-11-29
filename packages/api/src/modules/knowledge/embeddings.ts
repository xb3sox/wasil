import { openai } from "@ai-sdk/openai";
import { embedMany } from "ai";
import { createHash } from "node:crypto";

import { env } from "../../env";
import {
  assertWorkspaceId,
  EmbeddingProviderError,
  generateEmbeddingInputSchema,
} from "../core/contracts";
import { estimateTokens } from "./chunker";

import type {
  GenerateEmbeddingInput,
  GenerateEmbeddingOutput,
  IEmbeddingProvider,
} from "../core/contracts";

const DEFAULT_MODEL = "text-embedding-3-small";
const DEFAULT_DIMENSIONS = 1536;
const EMBED_TIMEOUT_MS = 10_000;

export type OpenAIEmbedManyFn = (options: {
  model: ReturnType<typeof openai.embedding>;
  values: string[];
  providerOptions?: { openai: { dimensions: number } };
  abortSignal?: AbortSignal;
}) => Promise<{
  embeddings: number[][];
  usage?: { tokens?: number };
}>;

export function createOpenAIEmbeddingProvider(
  modelName = DEFAULT_MODEL,
  dimensions = DEFAULT_DIMENSIONS,
  deps: { embedManyFn?: OpenAIEmbedManyFn } = {},
): IEmbeddingProvider {
  const embedManyImpl = deps.embedManyFn ?? embedMany;

  return {
    getDimensions: () => dimensions,
    async generateEmbeddings(
      input: GenerateEmbeddingInput,
    ): Promise<GenerateEmbeddingOutput> {
      const parsed = generateEmbeddingInputSchema.parse(input);
      assertWorkspaceId(parsed.workspaceId);

      if (parsed.dimensions !== undefined && parsed.dimensions !== dimensions) {
        throw new EmbeddingProviderError(
          `Embedding dimension mismatch: expected ${dimensions}, got ${parsed.dimensions}`,
        );
      }

      const model = parsed.model ?? modelName;
      const targetDimensions = parsed.dimensions ?? dimensions;
      const includeDimensionsOption = model !== "text-embedding-ada-002";

      try {
        const result = await embedManyImpl({
          model: openai.embedding(model),
          values: parsed.texts,
          ...(includeDimensionsOption
            ? { providerOptions: { openai: { dimensions: targetDimensions } } }
            : {}),
          abortSignal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
        });

        for (const vec of result.embeddings) {
          if (vec.length !== targetDimensions) {
            throw new EmbeddingProviderError(
              `Embedding dimension mismatch: expected ${targetDimensions}, got ${vec.length} from model ${model}`,
            );
          }
        }

        const totalTokens = result.usage?.tokens ?? 0;
        return {
          model,
          totalTokens,
          embeddings: result.embeddings.map((embedding, idx) => ({
            embedding,
            tokenCount: estimateTokens(parsed.texts[idx] ?? ""),
          })),
        };
      } catch (error) {
        throw new EmbeddingProviderError(
          error instanceof Error ? error.message : "Embedding request failed",
        );
      }
    },
  };
}

/**
 * Deterministic local embedding adapter for unit/integration tests without live OpenAI calls.
 * Produces normalized 1536-dim bag-of-trigrams vectors preserving lexical similarity.
 */
const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "do",
  "for",
  "from",
  "how",
  "in",
  "is",
  "it",
  "of",
  "on",
  "or",
  "that",
  "the",
  "this",
  "to",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "with",
]);

export function createDeterministicEmbeddingProvider(
  dimensions = DEFAULT_DIMENSIONS,
): IEmbeddingProvider {
  return {
    getDimensions: () => dimensions,
    async generateEmbeddings(
      input: GenerateEmbeddingInput,
    ): Promise<GenerateEmbeddingOutput> {
      const parsed = generateEmbeddingInputSchema.parse(input);
      assertWorkspaceId(parsed.workspaceId);

      if (parsed.dimensions !== undefined && parsed.dimensions !== dimensions) {
        throw new EmbeddingProviderError(
          `Embedding dimension mismatch: expected ${dimensions}, got ${parsed.dimensions}`,
        );
      }

      let totalTokens = 0;
      const embeddings = parsed.texts.map((text) => {
        const vec = Array.from({ length: dimensions }, () => 0);
        const tokens = text
          .toLowerCase()
          // Unicode-aware so Arabic text gets a real (lexical) vector, not
          // an all-zero one whose cosine distance is NaN.
          .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
          .split(/\s+/)
          .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

        for (const token of tokens) {
          const hash = createHash("sha256").update(token).digest();
          const idx = hash.readUInt16BE(0) % dimensions;
          vec[idx] = (vec[idx] ?? 0) + 1;
        }

        const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0)) || 1;
        const normalized = vec.map((v) => v / norm);
        const tokenCount = estimateTokens(text);
        totalTokens += tokenCount;
        return { embedding: normalized, tokenCount };
      });

      return {
        model: parsed.model ?? "deterministic-test-1536",
        totalTokens,
        embeddings,
      };
    },
  };
}

export function createDefaultEmbeddingProvider(): IEmbeddingProvider {
  if (env.OPENAI_API_KEY) {
    return createOpenAIEmbeddingProvider();
  }
  return createDeterministicEmbeddingProvider();
}
