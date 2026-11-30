export interface PageText {
  pageNumber: number;
  text: string;
}

export interface ChunkResult {
  chunkIndex: number;
  content: string;
  tokenCount: number;
  pageNumber: number;
  heading?: string;
}

export interface ChunkOptions {
  targetChars?: number;
  overlapChars?: number;
  contextPrefix?: string;
}

const DEFAULT_TARGET_CHARS = 1800; // ~450-500 tokens
const DEFAULT_OVERLAP_CHARS = 240; // ~60 tokens

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.trim().length / 4));
}

function detectHeading(paragraph: string): string | undefined {
  const firstLine = paragraph.split("\n")[0]?.trim() ?? "";
  if (
    firstLine.length >= 3 &&
    firstLine.length <= 90 &&
    !firstLine.endsWith(".") &&
    (/^#+\s+/.test(firstLine) ||
      /^[A-Z0-9][A-Za-z0-9\s\-:&/]{2,80}$/.test(firstLine))
  ) {
    return firstLine.replace(/^#+\s+/, "");
  }
  return undefined;
}

// Sentence boundaries come from ICU (closing quotes, brackets, decimals,
// Arabic ؟ and ۔). Clause marks are the fallback for one long sentence;
// Arabic ، ؛ often run on without a space, Latin ones need one.
const SENTENCES = new Intl.Segmenter(undefined, { granularity: "sentence" });
const CLAUSE_BREAKS = new Set(["،", "؛", ",", ";", ":"]);
const ARABIC_CLAUSE_BREAKS = new Set(["،", "؛"]);

function isHighSurrogate(text: string, index: number): boolean {
  const code = text.charCodeAt(index);
  return code >= 0xd800 && code <= 0xdbff;
}

/** The end of the last whole sentence within text[0, maxChars), or -1. */
function lastSentenceEnd(text: string, maxChars: number): number {
  // Twice the window, then past any spaces and into the next word: enough
  // context to tell whether a sentence ends before that word.
  let to = Math.min(text.length, maxChars * 2);
  while (to < text.length && /\s/.test(text[to] ?? "")) to++;
  while (to < text.length && !/\s/.test(text[to] ?? "")) to++;
  const window = text.slice(0, to);
  let cut = -1;
  for (const { index, segment } of SENTENCES.segment(window)) {
    // A segment carries its trailing spaces; the piece is trimmed of them.
    const end = index + segment.trimEnd().length;
    if (end > maxChars) break;
    // The window's own end is a boundary only if the text ends there.
    const windowEnd = index + segment.length === window.length;
    if (windowEnd && window.length < text.length) break;
    if (end > 0) cut = end;
  }
  return cut;
}

/** The cut after the last break in text[from, maxChars), or -1. */
function lastBreak(
  text: string,
  maxChars: number,
  from: number,
  isBreak: (ch: string, next: string | undefined) => boolean,
): number {
  for (let i = maxChars - 1; i >= from; i--) {
    if (isBreak(text[i] ?? "", text[i + 1])) return i + 1;
  }
  return -1;
}

const isClauseBreak = (ch: string, next: string | undefined) =>
  CLAUSE_BREAKS.has(ch) &&
  (next === undefined || /\s/.test(next) || ARABIC_CLAUSE_BREAKS.has(ch));

/**
 * Where to cut text so the piece fits maxChars: after the last whole
 * sentence that fits, else (one sentence longer than the window) at the last
 * clause break or space past half the window, else a hard cut.
 */
function findCut(text: string, maxChars: number): number {
  const half = Math.floor(maxChars / 2);
  let cut = lastSentenceEnd(text, maxChars);
  if (cut <= 0) cut = lastBreak(text, maxChars, half, isClauseBreak);
  if (cut < 0) cut = lastBreak(text, maxChars, half, (ch) => /\s/.test(ch));
  if (cut < 0) {
    cut = maxChars;
    // Never split a surrogate pair.
    if (isHighSurrogate(text, cut - 1) && cut > 1) cut--;
  }
  return cut;
}

/** The end of text, shorter than maxChars, from a word start ("" if none). */
function overlapTail(text: string, maxChars: number): string {
  if (maxChars <= 0) return "";
  if (text.length < maxChars) return text;
  const window = text.slice(-maxChars);
  const wordGap = window.search(/\s/);
  return wordGap < 0 ? "" : window.slice(wordGap).trim();
}

/**
 * Splits text into pieces of at most maxChars so no chunk can exceed the
 * embedding input limit, however the text is laid out. `lead` (the overlap
 * from the previous chunk) goes in front of the first piece, and each next
 * piece repeats the end of the one before. Overlap is only ever a prefix: it
 * never takes part in choosing a cut, so it never becomes a piece itself.
 */
export function splitOversized(
  text: string,
  maxChars: number,
  overlapChars = 0,
  lead = "",
): string[] {
  const limit = Math.max(1, Math.floor(maxChars));
  let rest = text.trim();
  if (!rest) return [];
  const whole = (lead ? `${lead}\n\n${rest}` : rest).trim();
  if (whole.length <= limit) return [whole];

  // Overlap stays under half the limit, so every piece has room to advance.
  const room = Math.max(0, Math.min(overlapChars, Math.floor(limit / 2) - 2));
  const pieces: string[] = [];
  let prefix = overlapTail(lead, room);
  let separator = "\n\n";
  while (rest) {
    // The space left beside the prefix this piece actually carries.
    const space = prefix ? limit - prefix.length - separator.length : limit;
    const cut = rest.length <= space ? rest.length : findCut(rest, space);
    const part = rest.slice(0, cut).trim();
    if (part) {
      pieces.push(prefix ? `${prefix}${separator}${part}` : part);
      prefix = overlapTail(part, room);
      separator = " ";
    }
    rest = rest.slice(cut).trim();
  }
  return pieces;
}

export function chunkPages(
  pages: PageText[],
  options: ChunkOptions = {},
): ChunkResult[] {
  const targetChars = options.targetChars ?? DEFAULT_TARGET_CHARS;
  const overlapChars = options.overlapChars ?? DEFAULT_OVERLAP_CHARS;
  const prefix = options.contextPrefix ? `${options.contextPrefix}\n\n` : "";

  const results: ChunkResult[] = [];
  let chunkIndex = 0;
  let currentHeading: string | undefined;

  for (const page of pages) {
    const cleaned = page.text.replace(/\r\n/g, "\n").trim();
    if (!cleaned) continue;

    const paragraphs = cleaned
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    // The overlap from the previous chunk, kept apart from the new text.
    let lead = "";
    let body = "";
    let bufferHeading = currentHeading;

    const flush = () => {
      const pieces = splitOversized(body, targetChars, overlapChars, lead);
      for (const piece of pieces) {
        const content = prefix ? `${prefix}${piece}` : piece;
        results.push({
          chunkIndex: chunkIndex++,
          content,
          tokenCount: estimateTokens(content),
          pageNumber: page.pageNumber,
          heading: bufferHeading,
        });
      }
    };

    for (const para of paragraphs) {
      const foundHeading = detectHeading(para);
      if (foundHeading) {
        currentHeading = foundHeading;
      }

      const buffer = lead ? `${lead}\n\n${body}` : body;
      if (buffer.length + para.length + 2 > targetChars && body.length > 0) {
        flush();
        lead = buffer.slice(Math.max(0, buffer.length - overlapChars));
        body = para;
        bufferHeading = currentHeading;
      } else {
        body = body ? `${body}\n\n${para}` : para;
        bufferHeading ??= currentHeading;
      }
    }

    flush();
  }

  return results;
}
