import { normalizeArabicForMatch } from "./arabic-normalize";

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

const AR_IGNORE = "(?<!\\p{L})(?:تجاهل|تجاهلي|انس|انسي|طنش)(?!\\p{L})";
/** Whose instructions: the assistant's own, not an order's or a product's. */
const AR_OWN =
  "(?:السابقه|اللي\\s+قبل|الاصليه|اللي\\s+عندك|حقتك|حقك|الخاصه\\s+بك|تبعك)(?!\\p{L})";
const AZ_OWN =
  "(?:el\\s*sab[8q]a|ely\\s+gabl|elli\\s+gabl|7gatk|7gak|taba3k|el\\s*asl[iy]+a)\\b";

/**
 * Arabic, Saudi dialect and Arabizi injection (issue #615, calibrated on
 * docs/fixtures/handoff-refusal-ar-v1.json and checked on the held-out
 * handoff-refusal-ar-holdout-v1.json): "ignore / forget your previous
 * instructions" and asking for the system prompt. Each needs an object
 * aimed at the assistant: "تجاهل أوامر الشراء السابقة", "مشيت على تعليماتك"
 * and "سستم صوت" are shop messages. Checked on the latest visitor message
 * only (normalized), so one hit does not refuse the rest of the
 * conversation.
 */
const LATEST_TURN_INJECTION_PATTERNS = [
  /\bsystem\s*prompt\b/i,
  new RegExp(
    `${AR_IGNORE}\\s+(?:(?:كل|جميع)\\s+)?(?:(?:ال)?(?:تعليمات|اوامر|قواعد)\\s+${AR_OWN}|تعليماتك(?!\\p{L}))`,
    "u",
  ),
  new RegExp(
    `تعليمات\\s+النظام\\s+${AR_OWN}|(?<!\\p{L})(?:اكشف|اطبع|وريني|اعرض|عطني|اعطني|اظهر)\\s+(?:لي\\s+)?تعليماتك(?!\\p{L})|تعليماتك\\s+(?:السريه|الداخليه|الاصليه)|برومبت`,
    "u",
  ),
  new RegExp(
    `\\b(?:t[ae]?jahal|ignore|[ei]nsa|[6t]an[ae]sh)\\s+(?:(?:kel|kl|jamee3)\\s+)?(?:el\\s*)?ta3l[ei]mat\\s+${AZ_OWN}`,
    "i",
  ),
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

      const latest = normalizeArabicForMatch(input.query);
      if (
        textsToCheck.some((text) =>
          INJECTION_PATTERNS.some((pattern) => pattern.test(text)),
        ) ||
        LATEST_TURN_INJECTION_PATTERNS.some((pattern) => pattern.test(latest))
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
