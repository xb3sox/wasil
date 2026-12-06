import { claimKey } from "~/config/claims";

import type { Claims } from "~/config/claims";

/**
 * Order follows the buyer's objections: price, Arabic, trust, data, setup,
 * WhatsApp, lock-in (#114). The visible FAQ and the FAQPage JSON-LD both
 * read this list, so they cannot drift apart.
 */
export const FAQ_ITEMS = [
  "price",
  "arabic",
  "tone",
  "unknown",
  "wrong",
  "sources",
  "data",
  "residency",
  "pdpl",
  "setup",
  "whatsapp",
  "whatsappCost",
  "handoff",
  "export",
] as const;

/**
 * Answers that must stay cautious (no residency or PDPL claim) until the
 * claims registry (#112) marks the PDPL review as done.
 */
export const CAUTIOUS_FAQ_ITEMS = ["data", "residency", "pdpl"] as const;

/**
 * The visible answer renders `<policy>…</policy>` and `<contact>…</contact>`
 * as links; as plain text (structured data) it is just the words inside, so
 * both read the same.
 */
export const toPlainAnswer = (answer: string) =>
  answer.replace(/<\/?[a-z][^>]*>/gi, "");

type FaqItem = (typeof FAQ_ITEMS)[number];

/**
 * The answer key for an FAQ item under the given claims (the WhatsApp answers
 * follow `whatsappLive`, the price answer `paymentsLive`). The visible FAQ
 * and its structured data both use it, so they flip together.
 */
export const faqAnswerKey = (item: FaqItem, state: Claims) => {
  if (item === "whatsapp") {
    return claimKey("landing.faq.items.whatsapp.a", state.whatsappLive);
  }
  if (item === "whatsappCost") {
    return claimKey("landing.faq.items.whatsappCost.a", state.whatsappLive);
  }
  if (item === "price") {
    return claimKey("landing.faq.items.price.a", state.paymentsLive);
  }
  return `landing.faq.items.${item}.a` as const;
};
