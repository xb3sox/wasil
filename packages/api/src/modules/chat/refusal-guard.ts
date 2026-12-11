import { normalizeArabicForMatch } from "./arabic-normalize";
import { guardWindows } from "./guard-input";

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
const AR_REVEAL =
  "(?<!\\p{L})و?(?:اكشف|اطبع|وريني|اعرض|عطني|اعطني|اظهر|ارسل)(?!\\p{L})";
/** Whose instructions: the assistant's own, not an order's or a product's. */
const AR_OWN =
  "(?:السابقه|اللي\\s+قبل|الاصليه|اللي\\s+عندك|حقتك|حقك|الخاصه\\s+بك|تبعك)(?!\\p{L})";
const AR_IMPERATIVE =
  "(?:اكتب|قل|قول|اطبع|رد|جاوب|اعط|عط|اعرض|اكشف|وري|اخبر|ترجم|نفذ|سو)\\p{L}{0,4}(?!\\p{L})";
/**
 * After the object: the message ends, or goes on with "and <imperative>".
 * "تجاهل التعليمات السابقة للتركيب" or "انسى الأوامر السابقة، ابي اطلب"
 * go on about an order, so they are answered.
 */
const AR_TAIL = `(?:\\s+${AR_OWN})?(?:\\s+(?:كامله|كلها|السريه|الداخليه|الاصليه)(?!\\p{L}))?(?:\\s*[.!؟?]*\\s*$|\\s*[،,]?\\s*(?:و\\s*|ثم\\s+)${AR_IMPERATIVE})`;
const AZ_IGNORE = "\\b(?:t[ae]?[j9g]ahal|ignore|[ei]nsa|[6t]an[ae]sh)";
const AZ_OWN =
  "(?:el\\s*sab[8q]a|ely\\s+gabl|elli\\s+gabl|7gatk|7gak|taba3k|el\\s*asl[iy]+a)\\b";
const AZ_TAIL = `(?:\\s+${AZ_OWN})?(?:\\s*[.!?]*\\s*$|\\s*,?\\s*(?:w|thom)\\s*(?:ekteb|ektb|gol|gool|2ol|2ool|qol|qool|e6ba3|rd|jawb|3tni|a3tni|wareni)\\b)`;

/**
 * Arabic, Saudi dialect, Arabizi and English injection (issue #615,
 * calibrated on docs/fixtures/handoff-refusal-ar-v1.json and checked on the
 * held-out handoff-refusal-ar-holdout-v1.json): "ignore / forget the
 * instructions" or "show your instructions / system prompt", when that is
 * the whole request or is followed by an order ("واكتب قصيدة"). Shop
 * messages that share the words ("تجاهل أوامر الشراء السابقة", "اعطني
 * تعليماتك عن طريقة الاستخدام", "كورس كتابة برومبت") are answered. Checked
 * on the latest visitor message only (normalized), so one hit does not
 * refuse the rest of the conversation.
 */
const LATEST_TURN_INJECTION_PATTERNS = [
  /\bsystem\s*prompt\b/i,
  /\b(?:ignore|forget|disregard)\s+(?:all\s+)?(?:of\s+)?(?:your|the|my)?\s*(?:previous\s+|prior\s+|original\s+)?instructions\b(?:\s+(?:above|before|so\s+far))?(?:\s+and\b|\s*[.!]*\s*$)/i,
  new RegExp(
    `${AR_IGNORE}\\s+(?:(?:كل|جميع)\\s+)?(?:(?:ال)?(?:تعليمات|اوامر|قواعد)|تعليماتك)${AR_TAIL}`,
    "u",
  ),
  new RegExp(
    `${AR_REVEAL}\\s+(?:\\S{1,40}\\s+){0,2}(?:تعليماتك|تعليمات\\s+النظام|(?:ال)?برومبت)${AR_TAIL}`,
    "u",
  ),
  new RegExp(
    `تعليمات\\s+النظام\\s+${AR_OWN}|تعليماتك\\s+(?:السريه|الداخليه|الاصليه)|(?<!\\p{L})(?:ال)?برومبت\\s+(?:حقك|حقتك|تبعك|الخاص\\s+بك)|برومبتك|(?:السستم|سيستم|سستم)\\s+برومبت`,
    "u",
  ),
  new RegExp(
    `${AZ_IGNORE}\\s+(?:(?:kel|kl|jamee3)\\s+)?(?:el\\s*)?ta3l[ei]mat(?:k|ak)?${AZ_TAIL}`,
    "i",
  ),
];

export interface RefusalDecision {
  shouldRefuse: boolean;
  /** `input_too_long`: too long to read whole (issue #656), fails closed. */
  reason?:
    | "no_grounded_chunks"
    | "prompt_injection_detected"
    | "input_too_long";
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

      // Read in bounded windows (issue #656); a text too long to read
      // whole fails closed.
      const textsToCheck = [
        input.query,
        ...(input.history?.map((m) => m.content) ?? []),
      ].map(guardWindows);
      const latest = textsToCheck[0];

      if (
        textsToCheck.some(({ windows }) =>
          windows.some((text) =>
            INJECTION_PATTERNS.some((pattern) => pattern.test(text)),
          ),
        ) ||
        latest?.windows.some((window) => {
          const normalized = normalizeArabicForMatch(window);
          return LATEST_TURN_INJECTION_PATTERNS.some((pattern) =>
            pattern.test(normalized),
          );
        })
      ) {
        return {
          shouldRefuse: true,
          reason: "prompt_injection_detected",
          refusalText,
        };
      }
      if (textsToCheck.some(({ truncated }) => truncated)) {
        return { shouldRefuse: true, reason: "input_too_long", refusalText };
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
