/**
 * Longest text the regex guards see: the longest message the chat schema
 * accepts (20 text parts of 8,000 chars), so a real message is never cut
 * (a cut would hide a request after padding, or fake an end of text).
 */
export const GUARD_TEXT_MAX_CHARS = 20 * 8000;

/**
 * Bounds regex guard work on visitor text (issue #656): a run of 2+
 * whitespace characters becomes its first one ("\n" when it holds a line
 * break, since clauses and phone numbers stop at lines), then the text is
 * capped at `GUARD_TEXT_MAX_CHARS`. Long whitespace runs made the guards
 * quadratic; a single whitespace character is left as is.
 */
export function boundForMatch(text: string): string {
  return text
    .replace(/\s{2,}/g, (run) => (run.includes("\n") ? "\n" : run[0]!))
    .slice(0, GUARD_TEXT_MAX_CHARS);
}

/**
 * Folds the Arabic spelling variants writers mix freely, so the intent
 * patterns of the chat pipeline (handoff requests, prompt injection) match
 * one form (issue #615): tatweel (U+0640) and harakat (U+064B–U+0652) are
 * removed, أ إ آ become ا, ى becomes ي and ة becomes ه. Latin text is left
 * as is (the patterns are case-insensitive). The result is
 * `boundForMatch`ed.
 */
export function normalizeArabicForMatch(text: string): string {
  return boundForMatch(
    text
      .replace(/[ـً-ْ]/g, "")
      .replace(/[أإآ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه"),
  );
}
