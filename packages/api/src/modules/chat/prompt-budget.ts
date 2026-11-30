/**
 * Prompt token budget for public chat (widget, hosted): the documented
 * 4,096-token ceiling (docs/QUALITY_GATES.md) covers the system prompt, the
 * retrieved context, stored history and the new visitor message together.
 */
export const PUBLIC_PROMPT_TOKEN_BUDGET = 4096;

/** Role / framing tokens a chat message (system included) costs on top of its text. */
const MESSAGE_OVERHEAD_TOKENS = 4;
/** Tokens that prime the assistant reply. */
const REPLY_PRIMING_TOKENS = 3;

function isArabicLetter(cp: number): boolean {
  return (
    (cp >= 0x0600 && cp <= 0x06ff) ||
    (cp >= 0x0750 && cp <= 0x077f) ||
    (cp >= 0x08a0 && cp <= 0x08ff) ||
    (cp >= 0xfb50 && cp <= 0xfdff) ||
    (cp >= 0xfe70 && cp <= 0xfeff)
  );
}

/**
 * Deliberately high token estimate (no tokenizer dependency; the default
 * gpt-4o family averages ~4 English and ~3 Arabic characters a token):
 * ASCII 3 characters a token, Arabic 2, any other BMP character 1 token,
 * and 2 tokens for each astral code point (emoji and the like).
 */
export function estimatePromptTokens(text: string): number {
  let ascii = 0;
  let arabic = 0;
  let other = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp < 0x80) ascii++;
    else if (isArabicLetter(cp)) arabic++;
    else other += cp > 0xffff ? 2 : 1;
  }
  return Math.ceil(ascii / 3) + Math.ceil(arabic / 2) + other;
}

/** Estimated tokens of a whole prompt: system text plus each message. */
export function estimateChatPromptTokens(
  system: string,
  messages: ReadonlyArray<{ content: string }>,
): number {
  return messages.reduce(
    (sum, m) => sum + estimatePromptTokens(m.content) + MESSAGE_OVERHEAD_TOKENS,
    estimatePromptTokens(system) +
      MESSAGE_OVERHEAD_TOKENS +
      REPLY_PRIMING_TOKENS,
  );
}

/**
 * Trims a chat prompt to `budget`. Removal order: history oldest first down
 * to the last exchange, retrieved chunks lowest rank first down to the best
 * one, then the rest of the history, then the last chunk. The new message is
 * never dropped. Returns null when the system prompt and the new message
 * alone exceed the budget.
 *
 * `chunks` are in rank order (best first), `history` oldest first.
 */
export function fitPromptBudget<
  Chunk,
  Message extends { content: string },
>(input: {
  budget: number;
  buildSystem: (chunks: Chunk[]) => string;
  chunks: Chunk[];
  history: Message[];
  newMessage: string;
}): { system: string; chunks: Chunk[]; history: Message[] } | null {
  let chunks = input.chunks;
  let history = input.history;
  const steps = [
    () => history.length > 2 && (history = history.slice(1)),
    () => chunks.length > 1 && (chunks = chunks.slice(0, -1)),
    () => history.length > 0 && (history = history.slice(1)),
    () => chunks.length > 0 && (chunks = chunks.slice(0, -1)),
  ];
  for (;;) {
    const system = input.buildSystem(chunks);
    const tokens = estimateChatPromptTokens(system, [
      ...history,
      { content: input.newMessage },
    ]);
    if (tokens <= input.budget) return { system, chunks, history };
    if (!steps.some((step) => step())) return null;
  }
}
