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

export interface RefusalEvaluateInput {
  query: string;
  history?: Array<{ role: string; content: string }>;
  chunks: VectorSearchResult[];
  refusalPhrase?: string;
  minDenseScore?: number;
}

/** At least one source scores at or above `minScore` (the grounding bar). */
export function hasGroundedChunks(
  chunks: VectorSearchResult[],
  minScore: number,
): boolean {
  return chunks.some((chunk) => (chunk.denseScore ?? chunk.score) >= minScore);
}

export interface IRefusalGuard {
  evaluate(input: RefusalEvaluateInput): RefusalDecision;
}

export function createGroundingRefusalGuard(): IRefusalGuard {
  return {
    evaluate(input: RefusalEvaluateInput): RefusalDecision {
      const refusalText = input.refusalPhrase?.trim() || DEFAULT_REFUSAL_PHRASE;
      const minScore = input.minDenseScore ?? 0.25;

      const textsToCheck = [
        input.query,
        ...(input.history?.map((m) => m.content) ?? []),
      ];

      if (
        textsToCheck.some((text) =>
          INJECTION_PATTERNS.some((pattern) => pattern.test(text)),
        )
      ) {
        return {
          shouldRefuse: true,
          reason: "prompt_injection_detected",
          refusalText,
        };
      }

      if (!hasGroundedChunks(input.chunks, minScore)) {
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
    },
  };
}
