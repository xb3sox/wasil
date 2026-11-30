/**
 * Prompt token budget for public chat (widget, hosted): the documented
 * 4,096-token ceiling (docs/QUALITY_GATES.md) covers the system prompt, the
 * retrieved context, stored history and the new visitor message together.
 */
export const PUBLIC_PROMPT_TOKEN_BUDGET = 4096;

/** Role / framing tokens a chat message costs on top of its text. */
const MESSAGE_OVERHEAD_TOKENS = 4;

/**
 * Deliberately high token estimate (no tokenizer dependency): ~3 ASCII
 * characters a token (English averages ~4) and ~2 other characters a token
 * (Arabic averages ~3 on the default gpt-4o family tokenizer).
 */
export function estimatePromptTokens(text: string): number {
  let ascii = 0;
  let other = 0;
  for (const ch of text) {
    if (ch.charCodeAt(0) < 128) ascii++;
    else other++;
  }
  return Math.ceil(ascii / 3) + Math.ceil(other / 2);
}

/** Estimated tokens of a whole prompt: system text plus each message. */
export function estimateChatPromptTokens(
  system: string,
  messages: ReadonlyArray<{ content: string }>,
): number {
  return messages.reduce(
    (sum, m) => sum + estimatePromptTokens(m.content) + MESSAGE_OVERHEAD_TOKENS,
    estimatePromptTokens(system),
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
