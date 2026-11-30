/**
 * Canned-reply search and the `/` trigger in the composer. Pure, so Arabic
 * matching and caret handling are unit-tested.
 */
export interface CannedReply {
  id: string;
  title: string;
  body: string;
}

const DIACRITICS = /[ً-ٰٟۖ-ۭ]/g;
const ARABIC_INDIC = /[٠-٩]/g;
const EXTENDED_INDIC = /[۰-۹]/g;

/**
 * Folds text for matching: case, Arabic diacritics and tatweel, alef, yeh and
 * teh-marbuta variants, and Arabic-Indic digits, so a search for an
 * unmarked word finds its vowelled spelling.
 */
export function normalizeSearch(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(DIACRITICS, "")
    .replace(/ـ/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(ARABIC_INDIC, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(EXTENDED_INDIC, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\s+/g, " ")
    .trim();
}

function score(reply: CannedReply, terms: string[]): number {
  const title = normalizeSearch(reply.title);
  const body = normalizeSearch(reply.body);
  let total = 0;
  for (const term of terms) {
    if (title.startsWith(term)) total += 3;
    else if (title.split(" ").some((word) => word.startsWith(term))) total += 2;
    else if (title.includes(term)) total += 1.5;
    else if (body.includes(term)) total += 1;
    else return -1;
  }
  return total;
}

/** Replies matching every word of the query, best first; all when empty. */
export function matchCannedReplies(
  replies: CannedReply[],
  query: string,
): CannedReply[] {
  const terms = normalizeSearch(query).split(" ").filter(Boolean);
  if (terms.length === 0) return replies;
  return replies
    .map((reply, index) => ({ reply, index, rank: score(reply, terms) }))
    .filter((entry) => entry.rank >= 0)
    .sort((a, b) => b.rank - a.rank || a.index - b.index)
    .map((entry) => entry.reply);
}

export interface SlashToken {
  /** Index of the `/` that opened the picker. */
  start: number;
  query: string;
  /** Browsing from the toolbar: nothing typed, so nothing to replace. */
  virtual?: boolean;
}

/**
 * The `/word` the caret is in: a slash at the start or after whitespace, with
 * no whitespace between it and the caret. Null when the picker should be shut.
 */
export function slashTokenAt(value: string, caret: number): SlashToken | null {
  const before = value.slice(0, caret);
  const start = before.lastIndexOf("/");
  if (start === -1) return null;
  if (start > 0 && !/\s/.test(before.charAt(start - 1))) return null;
  const query = before.slice(start + 1);
  return /\s/.test(query) ? null : { start, query };
}

/**
 * Replaces the whole `/word` (also the part after the caret) with the reply
 * text; the caret lands after it. A virtual token inserts at the caret.
 */
export function insertCannedReply(
  value: string,
  token: SlashToken,
  caret: number,
  body: string,
): { value: string; caret: number } {
  const tail = value.slice(caret);
  const rest = tail.search(/\s/);
  const end = token.virtual
    ? caret
    : caret + (rest === -1 ? tail.length : rest);
  const next = value.slice(0, token.start) + body + value.slice(end);
  return { value: next, caret: token.start + body.length };
}
