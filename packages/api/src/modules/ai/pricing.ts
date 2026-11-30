/**
 * Chat and utility model prices (issue #228). Pure, no env import: the
 * production configuration guard reads it before any preset loads.
 */

export interface ModelPrice {
  /** USD per 1M input (prompt) tokens. */
  inputUsd: number;
  /** USD per 1M output (completion) tokens. */
  outputUsd: number;
}

export const DEFAULT_CHAT_MODEL = "gpt-4o-mini";

/** Built-in prices, USD per 1M tokens. */
const BUILT_IN_PRICES_PER_1M: Readonly<Record<string, ModelPrice>> = {
  "gpt-4o-mini": { inputUsd: 0.15, outputUsd: 0.6 },
  "gpt-4.1-nano": { inputUsd: 0.1, outputUsd: 0.4 },
  "gpt-4o": { inputUsd: 2.5, outputUsd: 10.0 },
  "deterministic-test": { inputUsd: 0.15, outputUsd: 0.6 },
};

export function builtInModelPrice(model: string): ModelPrice | undefined {
  return Object.hasOwn(BUILT_IN_PRICES_PER_1M, model)
    ? BUILT_IN_PRICES_PER_1M[model]
    : undefined;
}

const PRICE = /^\d+(\.\d+)?$/;
/** USD per 1M tokens; no real model is near it. */
const MAX_PRICE_PER_1M = 1000;

/**
 * Parses AI_MODEL_PRICES: comma-separated `model=input/output` entries, USD
 * per 1M tokens (`qwen3:8b=0.05/0.2,my-model=1/2`). Unset or blank: no
 * operator prices. Returns null when any entry is malformed.
 */
export function parseModelPrices(
  raw: string | undefined,
): ReadonlyMap<string, ModelPrice> | null {
  const prices = new Map<string, ModelPrice>();
  if (!raw?.trim()) return prices;
  for (const entry of raw.split(",")) {
    const at = entry.lastIndexOf("=");
    const model = entry.slice(0, Math.max(at, 0)).trim();
    const [input, output, extra] = entry
      .slice(at + 1)
      .split("/")
      .map((part) => part.trim());
    if (
      at <= 0 ||
      !model ||
      extra !== undefined ||
      !input ||
      !output ||
      !PRICE.test(input) ||
      !PRICE.test(output)
    ) {
      return null;
    }
    const inputUsd = Number(input);
    const outputUsd = Number(output);
    // The cost column is numeric(10,6): a price must stay far below that.
    if (!(inputUsd <= MAX_PRICE_PER_1M && outputUsd <= MAX_PRICE_PER_1M)) {
      return null;
    }
    prices.set(model, { inputUsd, outputUsd });
  }
  return prices;
}
