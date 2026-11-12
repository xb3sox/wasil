// Landing-page structured data (JSON-LD) — server-side only.
//
// The builders are pure functions over the SAME sources the landing renders —
// the marketing dictionary (FAQ answers) and the pricing source of truth
// (src/lib/plans.ts) — so the schema can never advertise a price or an answer
// that is not on the page. tests/unit/seo-jsonld.test.ts pins that contract.
//
// Keep the SITE_URL fallback in sync with src/app/layout.tsx (and
// src/app/robots.ts / sitemap.ts): canonical origin is NEXT_PUBLIC_SITE_URL,
// falling back to the brand domain.

import { PLANS } from "@/lib/plans";
import { marketing } from "@/lib/i18n/dicts/marketing";

function siteUrl(): string {
  // Read at call time (not module scope) so tests can pin the fallback and
  // the override independently.
  return process.env.NEXT_PUBLIC_SITE_URL ?? "https://wasil.ai";
}

// Mirror of the FAQ accordion on the landing page (sections.tsx FAQ_KEYS) —
// both render from the marketing dict, so FAQPage schema always matches the
// visible content.
const FAQ_KEYS = [
  { q: "faqQ1", a: "faqA1" },
  { q: "faqQ2", a: "faqA2" },
  { q: "faqQ3", a: "faqA3" },
  { q: "faqQ4", a: "faqA4" },
  { q: "faqQ5", a: "faqA5" },
] as const;

// The plans the landing renders (sections.tsx PLAN_KEYS). ENTERPRISE is
// deliberately excluded — "by quotation" is not a schema.org Offer with a
// price, and a 0-price offer would be a lie.
const OFFER_PLAN_KEYS = ["TRIAL", "STARTER", "GROWTH", "BUSINESS"] as const;

export function buildLandingJsonLd(lang: "ar" | "en"): string {
  const landing = marketing[lang].landing;
  const origin = siteUrl();

  const offers = OFFER_PLAN_KEYS.map((key) => {
    const plan = PLANS[key];
    return {
      "@type": "Offer",
      name: lang === "ar" ? plan.nameAr : plan.nameEn,
      price: plan.priceSAR,
      priceCurrency: "SAR",
    };
  });

  const faq = FAQ_KEYS.map(({ q, a }) => ({
    "@type": "Question",
    name: landing[q],
    acceptedAnswer: { "@type": "Answer", text: landing[a] },
  }));

  const graph = [
    {
      "@type": "Organization",
      name: "Wasil AI",
      url: origin,
      logo: `${origin}/icon.svg`,
    },
    {
      "@type": "WebSite",
      name: "Wasil AI",
      url: origin,
      inLanguage: lang,
    },
    {
      "@type": "SoftwareApplication",
      name: "Wasil AI",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      inLanguage: lang,
      description: landing.heroSub,
      offers,
    },
    {
      "@type": "FAQPage",
      mainEntity: faq,
    },
  ];

  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph });
}
