import { afterEach, describe, expect, it } from "vitest";
import { buildLandingJsonLd } from "@/lib/server/seo";
import { marketing } from "@/lib/i18n/dicts/marketing";
import { PLANS } from "@/lib/plans";

/**
 * ISSUE-070: the landing ships a JSON-LD @graph (Organization, WebSite,
 * SoftwareApplication with plan offers, FAQPage). Structured data must never
 * advertise a price or an answer that is not rendered on the page, so the
 * builder reads the SAME sources the landing renders — src/lib/plans.ts and
 * the marketing dictionary. These pins keep the schema honest if either
 * source moves.
 */

interface JsonLdNode {
  "@type": string;
  [key: string]: unknown;
}

function parse(json: string): { "@context": string; "@graph": JsonLdNode[] } {
  return JSON.parse(json);
}

function node(doc: { "@graph": JsonLdNode[] }, type: string): JsonLdNode {
  const found = doc["@graph"].find((n) => n["@type"] === type);
  if (!found) throw new Error(`missing @graph node: ${type}`);
  return found;
}

const ORIG_SITE_URL = process.env.NEXT_PUBLIC_SITE_URL;

afterEach(() => {
  if (ORIG_SITE_URL === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
  else process.env.NEXT_PUBLIC_SITE_URL = ORIG_SITE_URL;
});

describe("landing JSON-LD", () => {
  it("emits a schema.org @graph with the four expected nodes", () => {
    const doc = parse(buildLandingJsonLd("ar"));
    expect(doc["@context"]).toBe("https://schema.org");
    expect(doc["@graph"].map((n) => n["@type"])).toEqual([
      "Organization",
      "WebSite",
      "SoftwareApplication",
      "FAQPage",
    ]);
  });

  it("SoftwareApplication offers mirror the PAID PLANS — SAR prices, no Enterprise, no zero-price trial", () => {
    const doc = parse(buildLandingJsonLd("en"));
    const app = node(doc, "SoftwareApplication");
    const offers = app.offers as Array<{
      "@type": string;
      name: string;
      price: number;
      priceCurrency: string;
    }>;
    // ISSUE-109 A1-23: TRIAL (priceSAR 0) was dropped from offers — a 0-price
    // Offer advertises "Free" rich treatment for a SaaS with a paid ladder.
    // The free trial stays fully explained on the page (FAQ Q6).
    expect(offers).toHaveLength(3);
    expect(offers.every((o) => o["@type"] === "Offer" && o.priceCurrency === "SAR" && o.price > 0)).toBe(true);
    expect(offers.map((o) => o.price)).toEqual([
      PLANS.STARTER.priceSAR,
      PLANS.GROWTH.priceSAR,
      PLANS.BUSINESS.priceSAR,
    ]);
    expect(offers.map((o) => o.name)).toContain(PLANS.GROWTH.nameEn);
    // ENTERPRISE is "by quotation" — a 0-price Offer would misrepresent it.
    expect(JSON.stringify(doc)).not.toContain("ENTERPRISE");
  });

  it("FAQPage questions mirror the rendered AR marketing dict", () => {
    const doc = parse(buildLandingJsonLd("ar"));
    const faq = node(doc, "FAQPage");
    const questions = faq.mainEntity as Array<{
      "@type": string;
      name: string;
      acceptedAnswer: { "@type": string; text: string };
    }>;
    expect(questions).toHaveLength(6);
    expect(questions[0]!.name).toBe(marketing.ar.landing.faqQ1);
    expect(questions[0]!.acceptedAnswer.text).toBe(marketing.ar.landing.faqA1);
    expect(questions[5]!.name).toBe(marketing.ar.landing.faqQ6);
    expect(questions[5]!.acceptedAnswer.text).toBe(marketing.ar.landing.faqA6);
    expect(
      questions.every((q) => q["@type"] === "Question" && q.acceptedAnswer["@type"] === "Answer"),
    ).toBe(true);
  });

  it("FAQPage questions mirror the rendered EN marketing dict", () => {
    const doc = parse(buildLandingJsonLd("en"));
    const faq = node(doc, "FAQPage");
    const questions = faq.mainEntity as Array<{
      name: string;
      acceptedAnswer: { text: string };
    }>;
    // ISSUE-109 A3-05: all six EN pairs pinned (was Q5/Q6 names only — an EN
    // answer drift wouldn't have tripped CI).
    const en = marketing.en.landing;
    expect(questions).toHaveLength(6);
    for (let i = 0; i < 6; i++) {
      const q = questions[i]!;
      expect(q.name).toBe(en[`faqQ${i + 1}` as keyof typeof en]);
      expect(q.acceptedAnswer.text).toBe(en[`faqA${i + 1}` as keyof typeof en]);
    }
  });

  it("falls back to the brand domain when NEXT_PUBLIC_SITE_URL is unset", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    const doc = parse(buildLandingJsonLd("en"));
    const org = node(doc, "Organization");
    expect(org.url).toBe("https://wasil.ai");
    expect(org.logo).toBe("https://wasil.ai/icon.svg");
  });

  it("honours the NEXT_PUBLIC_SITE_URL override", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://wasil.example";
    const doc = parse(buildLandingJsonLd("en"));
    expect(node(doc, "Organization").url).toBe("https://wasil.example");
    expect(node(doc, "WebSite").url).toBe("https://wasil.example");
  });
});
