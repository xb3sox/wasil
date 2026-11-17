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

export class OpenAIEmbeddingAdapter implements IEmbeddingProvider {
  private readonly modelName: string;
  private readonly dimensions: number;

  constructor(modelName = DEFAULT_MODEL, dimensions = DEFAULT_DIMENSIONS) {
    this.modelName = modelName;
    this.dimensions = dimensions;
  }

  getDimensions(): number {
    return this.dimensions;
  }

  async generateEmbeddings(
    input: GenerateEmbeddingInput,
  ): Promise<GenerateEmbeddingOutput> {
    const parsed = generateEmbeddingInputSchema.parse(input);
    assertWorkspaceId(parsed.workspaceId);

    const model = parsed.model ?? this.modelName;

    try {
      const result = await embedMany({
        model: openai.embedding(model),
        values: parsed.texts,
        abortSignal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
      });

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
  }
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

export class DeterministicEmbeddingAdapter implements IEmbeddingProvider {
  private readonly dimensions: number;

  constructor(dimensions = DEFAULT_DIMENSIONS) {
    this.dimensions = dimensions;
  }

  getDimensions(): number {
    return this.dimensions;
  }

  async generateEmbeddings(
    input: GenerateEmbeddingInput,
  ): Promise<GenerateEmbeddingOutput> {
    const parsed = generateEmbeddingInputSchema.parse(input);
    assertWorkspaceId(parsed.workspaceId);

    let totalTokens = 0;
    const embeddings = parsed.texts.map((text) => {
      const vec = Array.from({ length: this.dimensions }, () => 0);
      const tokens = text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

      for (const token of tokens) {
        const hash = createHash("sha256").update(token).digest();
        const idx = hash.readUInt16BE(0) % this.dimensions;
        vec[idx] = (vec[idx] ?? 0) + 1;
      }

      const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0)) || 1;
      const normalized = vec.map((v) => v / norm);
      const tokenCount = estimateTokens(text);
      totalTokens += tokenCount;
      return { embedding: normalized, tokenCount };
    });

    return {
      model: "deterministic-test-1536",
      totalTokens,
      embeddings,
    };
  }
}

export function createDefaultEmbeddingProvider(): IEmbeddingProvider {
  if (env.OPENAI_API_KEY) {
    return new OpenAIEmbeddingAdapter();
  }
  return new DeterministicEmbeddingAdapter();
}
