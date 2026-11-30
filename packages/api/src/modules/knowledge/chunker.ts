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

// Arabic marks never occur inside a number or a URL, and Arabic text often
// runs on without a space after them.
const ALWAYS_BREAKS = new Set(["؟", "۔", "،", "؛", "\n"]);

/** A break character that ends a word (so "3.50" is not a sentence end). */
const endsAt = (breaks: Set<string>) => (ch: string, next?: string) =>
  breaks.has(ch) &&
  (next === undefined || /\s/.test(next) || ALWAYS_BREAKS.has(ch));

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
 * Cuts text into pieces of at most maxChars: at the last sentence end that
 * fits, else the last clause break or space past half the window (so a long
 * sentence is not cut into tiny pieces), else a hard cut.
 */
function cutPieces(text: string, maxChars: number): string[] {
  const half = Math.floor(maxChars / 2);
  const pieces: string[] = [];
  let rest = text.trim();
  while (rest.length > maxChars) {
    let cut = lastBreak(rest, maxChars, 0, endsAt(SENTENCE_BREAKS));
    if (cut < 0) cut = lastBreak(rest, maxChars, half, endsAt(CLAUSE_BREAKS));
    if (cut < 0) cut = lastBreak(rest, maxChars, half, (ch) => /\s/.test(ch));
    if (cut < 0) {
      cut = maxChars;
      // Never split a surrogate pair.
      if (isHighSurrogate(rest, cut - 1) && cut > 1) cut--;
    }
    const piece = rest.slice(0, cut).trim();
    if (piece) pieces.push(piece);
    rest = rest.slice(cut).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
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
  const body = text.trim();
  if (!body) return [];
  const whole = (lead ? `${lead}\n\n${body}` : body).trim();
  if (whole.length <= limit) return [whole];

  // Room for a prefix (shorter than `room`) and its separator (2 at most).
  const room = Math.max(0, Math.min(overlapChars, Math.floor(limit / 2) - 2));
  const pieces: string[] = [];
  let prefix = overlapTail(lead, room);
  let separator = "\n\n";
  const budget = room > 0 ? limit - room - 1 : limit;
  for (const part of cutPieces(body, budget)) {
    pieces.push(prefix ? `${prefix}${separator}${part}` : part);
    prefix = overlapTail(part, room);
    separator = " ";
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
