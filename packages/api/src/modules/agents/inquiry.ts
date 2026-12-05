/** Arabic diacritics, superscript alef and tatweel. */
const ARABIC_MARKS = /[ً-ٰٟـ]/g;
/** Punctuation and symbols in any script (incl. Arabic ؟ and ،). */
const PUNCTUATION = /[\p{P}\p{S}]/gu;
const MAX_KEY_LENGTH = 500;

/**
 * Grouping key for an unanswered question (issue #90): the same question
 * asked with different case, spacing, punctuation or Arabic spelling
 * variants lands in one queue entry.
 */
export function normalizeInquiryQuestion(question: string): string {
  return question
    .normalize("NFKC")
    .toLowerCase()
    .replace(ARABIC_MARKS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(PUNCTUATION, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_KEY_LENGTH)
    .trim();
}
