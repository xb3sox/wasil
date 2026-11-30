/** Order follows the buyer's objections: price, Arabic, trust, setup. */
export const FAQ_ITEMS = [
  "price",
  "arabic",
  "unknown",
  "sources",
  "data",
  "setup",
  "whatsapp",
  "handoff",
] as const;

/**
 * The visible answer renders `<policy>…</policy>` as a link; as plain text
 * (structured data) it is just the words inside, so both read the same.
 */
export const toPlainAnswer = (answer: string) =>
  answer.replace(/<\/?[a-z][^>]*>/gi, "");
