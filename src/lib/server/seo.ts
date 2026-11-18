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
import { marketing, FAQ_KEYS } from "@/lib/i18n/dicts/marketing";

function siteUrl(): string {
  // Read at call time (not module scope) so tests can pin the fallback and
  // the override independently.
  return process.env.NEXT_PUBLIC_SITE_URL ?? "https://wasil.ai";
}

// The FAQ list is shared with the rendered accordion (sections/faq.tsx) via
// the FAQ_KEYS export from the marketing dict (ISSUE-109 A1-19: both files
// used to hand-maintain their own copy) — both render from the same source,
// so FAQPage schema always matches the visible content. ISSUE-108: Q6 (free
// trial) joined the rendered accordion long ago but was missing here — the
// schema now carries the full six.
// (FAQ_KEYS lives at the bottom of dicts/marketing.ts, next to TRUST_QUOTES.)

// The PAID plans the landing renders (sections/pricing.tsx). ENTERPRISE is
// deliberately excluded — "by quotation" is not a schema.org Offer with a
// price. TRIAL is excluded too (ISSUE-109 A1-23): a 0-price Offer advertises
// the product as free in rich results — misrepresenting a SaaS with a paid
// ladder. The free trial stays fully explained on the page (FAQ Q6).
const OFFER_PLAN_KEYS = ["STARTER", "GROWTH", "BUSINESS"] as const;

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
