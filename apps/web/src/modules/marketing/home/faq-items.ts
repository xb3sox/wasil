import { claimKey } from "~/config/claims";

import type { Claims } from "~/config/claims";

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

type FaqItem = (typeof FAQ_ITEMS)[number];

/**
 * The answer key for an FAQ item under the given claims (the WhatsApp answer
 * follows `whatsappLive`, the price answer `paymentsLive`). The visible FAQ
 * and its structured data both use it, so they flip together.
 */
export const faqAnswerKey = (item: FaqItem, state: Claims) => {
  if (item === "whatsapp") {
    return claimKey("landing.faq.items.whatsapp.a", state.whatsappLive);
  }
  if (item === "price") {
    return claimKey("landing.faq.items.price.a", state.paymentsLive);
  }
  return `landing.faq.items.${item}.a` as const;
};
