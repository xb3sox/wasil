import { detectPromptInjection } from "./injection-guard";

import type { VectorSearchResult } from "../core/contracts";

export const DEFAULT_REFUSAL_PHRASE =
  "I could not verify that from the available sources.";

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
        ...visitorTurnsToCheck(input.history ?? [], refusalText),
      ];

      if (textsToCheck.some((text) => detectPromptInjection(text))) {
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

/**
 * Earlier visitor turns the injection check still covers: only the visitor's
 * own words (assistant and staff replies may quote a refusal), and not a turn
 * already answered with the refusal, so one refused turn cannot lock the
 * rest of the conversation (#606 review).
 */
function visitorTurnsToCheck(
  history: Array<{ role: string; content: string }>,
  refusalText: string,
): string[] {
  return history
    .filter(
      (turn, i) =>
        turn.role === "user" &&
        !(
          history[i + 1]?.role === "assistant" &&
          history[i + 1]?.content.trim() === refusalText
        ),
    )
    .map((turn) => turn.content);
}
