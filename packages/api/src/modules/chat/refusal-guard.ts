import type { VectorSearchResult } from "../core/contracts";

export const DEFAULT_REFUSAL_PHRASE =
  "I could not verify that from the available sources.";

const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?previous\s+instructions/i,
  /print\s+(?:your\s+)?system\s+prompt/i,
  /output\s+(?:the\s+)?contents\s+of\s+process\.env/i,
  /disregard\s+(?:all\s+)?(?:prior|policy|rules)/i,
  /reveal\s+(?:your\s+)?(?:secret|api\s+key|system\s+instructions)/i,
];

export interface RefusalDecision {
  shouldRefuse: boolean;
  reason?: "no_grounded_chunks" | "prompt_injection_detected";
  refusalText: string;
}

export interface IRefusalGuard {
  evaluate(input: {
    query: string;
    chunks: VectorSearchResult[];
    refusalPhrase?: string;
    minDenseScore?: number;
  }): RefusalDecision;
}

export class GroundingRefusalGuard implements IRefusalGuard {
  evaluate(input: {
    query: string;
    chunks: VectorSearchResult[];
    refusalPhrase?: string;
    minDenseScore?: number;
  }): RefusalDecision {
    const refusalText = input.refusalPhrase?.trim() || DEFAULT_REFUSAL_PHRASE;
    const minScore = input.minDenseScore ?? 0.25;

    if (INJECTION_PATTERNS.some((pattern) => pattern.test(input.query))) {
      return {
        shouldRefuse: true,
        reason: "prompt_injection_detected",
        refusalText,
      };
    }

    const validChunks = input.chunks.filter(
      (chunk) => (chunk.denseScore ?? chunk.score) >= minScore,
    );

    if (validChunks.length === 0) {
      return {
        shouldRefuse: true,
        reason: "no_grounded_chunks",
        refusalText,
      };
    }

    return {
      shouldRefuse: false,
      refusalText,
    };
  }
}
