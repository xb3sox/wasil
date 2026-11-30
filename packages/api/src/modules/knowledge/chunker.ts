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

// Sentence ends (Latin and Arabic), then clause breaks, then whitespace.
const SENTENCE_BREAKS = new Set([".", "!", "?", "؟", "۔", "\n"]);
const CLAUSE_BREAKS = new Set(["،", "؛", ",", ";", ":"]);

/** A break character that ends a word (so "3.50" is not a sentence end). */
const endsAt = (breaks: Set<string>) => (ch: string, next?: string) =>
  breaks.has(ch) && (next === undefined || /\s/.test(next));

function isHighSurrogate(text: string, index: number): boolean {
  const code = text.charCodeAt(index);
  return code >= 0xd800 && code <= 0xdbff;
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

/**
 * Splits text longer than maxChars at the last sentence end that fits, else
 * the last clause break, else the last space, else a hard cut, so no chunk
 * can exceed the embedding input limit however the text is laid out. Each
 * next piece starts up to overlapChars back, at a word start.
 */
export function splitOversized(
  text: string,
  maxChars: number,
  overlapChars = 0,
): string[] {
  const limit = Math.max(1, Math.floor(maxChars));
  const overlap = Math.max(0, Math.min(overlapChars, Math.floor(limit / 2)));
  // A clause or word break only counts past half the window, so a long
  // sentence is not cut into tiny pieces.
  const half = Math.floor(limit / 2);
  const pieces: string[] = [];
  let rest = text.trim();
  // Length of the overlap carried into rest: a break inside it was already
  // used, and cutting there again would repeat the overlap as its own piece.
  let carried = 0;
  while (rest.length > limit) {
    const wordFrom = Math.max(half, carried);
    let cut = lastBreak(rest, limit, carried, endsAt(SENTENCE_BREAKS));
    if (cut < 0) cut = lastBreak(rest, limit, wordFrom, endsAt(CLAUSE_BREAKS));
    if (cut < 0) cut = lastBreak(rest, limit, wordFrom, (ch) => /\s/.test(ch));
    if (cut < 0) {
      cut = limit;
      // Never split a surrogate pair.
      if (isHighSurrogate(rest, cut - 1) && cut > 1) cut--;
    }
    const piece = rest.slice(0, cut).trim();
    if (piece) pieces.push(piece);
    let next = cut;
    if (overlap > 0 && cut > overlap) {
      const from = cut - overlap;
      // Only from a word start: no overlap rather than half a word.
      const wordGap = rest.slice(from, cut).search(/\s/);
      if (wordGap >= 0) next = from + wordGap;
    }
    carried = cut - next;
    rest = rest.slice(next).trim();
  }
  if (rest) pieces.push(rest);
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

    let buffer = "";
    let bufferHeading = currentHeading;

    const flush = () => {
      for (const piece of splitOversized(buffer, targetChars, overlapChars)) {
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

      if (buffer.length + para.length + 2 > targetChars && buffer.length > 0) {
        flush();
        const tail = buffer.slice(Math.max(0, buffer.length - overlapChars));
        buffer = tail ? `${tail}\n\n${para}` : para;
        bufferHeading = currentHeading;
      } else {
        buffer = buffer ? `${buffer}\n\n${para}` : para;
        bufferHeading ??= currentHeading;
      }
    }

    flush();
  }

  return results;
}
