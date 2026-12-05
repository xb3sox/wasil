import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { FAQ_ITEMS } from "~/modules/marketing/home/faq-items";

import { buildLandingJsonLd } from "./json-ld";

interface Marketing {
  product: { title: string; description: string };
  landing: {
    meta: { title: string; description: string };
    faq: { items: Record<string, { q: string; a: string }> };
  };
}

const read = (locale: string) =>
  JSON.parse(
    readFileSync(
      new URL(
        `../../../../packages/i18n/src/translations/${locale}/marketing.json`,
        import.meta.url,
      ),
      "utf8",
    ),
  ) as Marketing;

const build = (locale: string) => {
  const m = read(locale);
  return buildLandingJsonLd({
    base: "https://wasil.example",
    url: `https://wasil.example/${locale}`,
    locale,
    locales: ["ar", "en"],
    name: m.product.title,
    title: m.landing.meta.title,
    description: m.landing.meta.description,
    productDescription: m.product.description,
    faq: FAQ_ITEMS.map((item) => ({
      question: m.landing.faq.items[item]!.q,
      answer: m.landing.faq.items[item]!.a,
    })),
  });
};

describe.each(["ar", "en"])("landing JSON-LD (%s)", (locale) => {
  const graph = build(locale)["@graph"];

  it("keeps the organization, site, page and product, and adds the FAQ", () => {
    expect(graph.map((node) => node["@type"])).toEqual([
      "Organization",
      "WebSite",
      "WebPage",
      "SoftwareApplication",
      "FAQPage",
    ]);
  });

  it("states no prices, offers, ratings or reviews", () => {
    const json = JSON.stringify(graph);
    for (const forbidden of ["offers", "price", "aggregateRating", "review"]) {
      expect(json).not.toContain(`"${forbidden}`);
    }
  });

  it("FAQ mirrors the visible FAQ: same items, same text, plain answers", () => {
    const faq = graph.find((node) => node["@type"] === "FAQPage") as {
      mainEntity: { name: string; acceptedAnswer: { text: string } }[];
    };
    const items = read(locale).landing.faq.items;

    expect(faq.mainEntity).toHaveLength(FAQ_ITEMS.length);
    faq.mainEntity.forEach((entity, i) => {
      const item = items[FAQ_ITEMS[i]!]!;
      expect(entity.name).toBe(item.q);
      // Only the link markup differs from what the page shows.
      expect(entity.acceptedAnswer.text).toBe(
        item.a.replace(/<\/?(policy|security)>/g, ""),
      );
      expect(entity.acceptedAnswer.text).not.toMatch(/[<>]/);
    });
  });
});
