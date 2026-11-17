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
      const trimmed = buffer.trim();
      if (!trimmed) return;
      const content = prefix ? `${prefix}${trimmed}` : trimmed;
      results.push({
        chunkIndex: chunkIndex++,
        content,
        tokenCount: estimateTokens(content),
        pageNumber: page.pageNumber,
        heading: bufferHeading,
      });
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

    if (buffer.length > targetChars) {
      let start = 0;
      while (start < buffer.length) {
        const end = Math.min(start + targetChars, buffer.length);
        const slice = buffer.slice(start, end).trim();
        if (slice) {
          const content = prefix ? `${prefix}${slice}` : slice;
          results.push({
            chunkIndex: chunkIndex++,
            content,
            tokenCount: estimateTokens(content),
            pageNumber: page.pageNumber,
            heading: bufferHeading,
          });
        }
        if (end >= buffer.length) break;
        start = Math.max(start + 1, end - overlapChars);
      }
      buffer = "";
    }

    flush();
  }

  return results;
}
