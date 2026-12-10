/**
 * Folds the Arabic spelling variants writers mix freely, so the intent
 * patterns of the chat pipeline (handoff requests, prompt injection) match
 * one form (issue #615): tatweel (U+0640) and harakat (U+064B–U+0652) are
 * removed, أ إ آ become ا, ى becomes ي and ة becomes ه. Latin text is left
 * as is (the patterns are case-insensitive). The text is bounded first
 * (`boundGuardInput`).
 */
export function normalizeArabicForMatch(text: string): string {
  return boundGuardInput(text)
    .replace(/[ـً-ْ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");
}

/** Longest text the regex guards read: the start and the end of it. */
export const GUARD_INPUT_MAX_CHARS = 4_000;
const GUARD_INPUT_EDGE = GUARD_INPUT_MAX_CHARS / 2;

/**
 * Bounds what the regex guards (handoff, booking, contact details, prompt
 * injection) read, so a long message cannot make them slow (issue #656):
 * runs of spaces and tabs become one space, runs of line breaks one line
 * break, and past `GUARD_INPUT_MAX_CHARS` only the start and the end are
 * kept, joined by a line break (requests and injections open or close a
 * message; no pattern reads across a line break mid-message).
 */
export function boundGuardInput(text: string): string {
  const collapsed = text.replace(/[^\S\n]+/g, " ").replace(/ ?\n[\n ]*/g, "\n");
  if (collapsed.length <= GUARD_INPUT_MAX_CHARS) return collapsed;
  return `${collapsed.slice(0, GUARD_INPUT_EDGE)}\n${collapsed.slice(-GUARD_INPUT_EDGE)}`;
}
