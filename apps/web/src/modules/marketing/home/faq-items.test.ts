import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { CAUTIOUS_FAQ_ITEMS, FAQ_ITEMS, toPlainAnswer } from "./faq-items";

interface Marketing {
  landing: { faq: { items: Record<string, { q: string; a: string }> } };
}

const read = (locale: string) =>
  JSON.parse(
    readFileSync(
      new URL(
        `../../../../../../packages/i18n/src/translations/${locale}/marketing.json`,
        import.meta.url,
      ),
      "utf8",
    ),
  ) as Marketing;

/** Words that would state a residency or PDPL claim we cannot back yet. */
const CLAIMS = [
  /\bcompli(ant|es|ance)\b/i,
  /\bcertified\b/i,
  /\b(hosted|stored) in\b/i,
  /متوافق/,
  /ممتثل/,
  /معتمد/,
  /مستضاف/,
];

describe("landing FAQ", () => {
  it("has 14 unique questions", () => {
    expect(FAQ_ITEMS).toHaveLength(14);
    expect(new Set(FAQ_ITEMS).size).toBe(FAQ_ITEMS.length);
  });

  describe.each(["ar", "en"])("%s", (locale) => {
    const items = read(locale).landing.faq.items;

    it("has a question and answer for every item, and nothing else", () => {
      expect(Object.keys(items).sort()).toEqual([...FAQ_ITEMS].sort());
      for (const item of FAQ_ITEMS) {
        expect(items[item]?.q.trim()).toBeTruthy();
        expect(items[item]?.a.trim()).toBeTruthy();
      }
    });

    it("keeps PDPL and residency answers cautious", () => {
      for (const item of CAUTIOUS_FAQ_ITEMS) {
        const text = `${items[item]!.q} ${toPlainAnswer(items[item]!.a)}`;
        for (const claim of CLAIMS) expect(text).not.toMatch(claim);
      }
    });
  });
});
