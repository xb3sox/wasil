import { toPlainAnswer } from "~/modules/marketing/home/faq-items";

/**
 * Structured data for the landing page. Limited to facts the page states:
 * who we are, the site, the product and the FAQ it shows. No offers, prices,
 * ratings or reviews.
 */

interface LandingJsonLdInput {
  /** Public origin, no trailing slash. */
  readonly base: string;
  /** Absolute URL of this page in this language. */
  readonly url: string;
  readonly locale: string;
  readonly locales: readonly string[];
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly productDescription: string;
  /** The FAQ exactly as the page shows it (question, answer markup). */
  readonly faq: readonly { question: string; answer: string }[];
}

export const buildLandingJsonLd = ({
  base,
  url,
  locale,
  locales,
  name,
  title,
  description,
  productDescription,
  faq,
}: LandingJsonLdInput) => ({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${base}/#organization`,
      name,
      url: base,
      logo: `${base}/icon.svg`,
    },
    {
      "@type": "WebSite",
      "@id": `${base}/#website`,
      name,
      url: base,
      inLanguage: [...locales],
      publisher: { "@id": `${base}/#organization` },
    },
    {
      "@type": "WebPage",
      "@id": `${url}#webpage`,
      url,
      name: title,
      description,
      inLanguage: locale,
      isPartOf: { "@id": `${base}/#website` },
    },
    {
      "@type": "SoftwareApplication",
      name,
      url,
      description: productDescription,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      inLanguage: [...locales],
      publisher: { "@id": `${base}/#organization` },
    },
    {
      "@type": "FAQPage",
      "@id": `${url}#faq`,
      url: `${url}#faq`,
      inLanguage: locale,
      isPartOf: { "@id": `${url}#webpage` },
      mainEntity: faq.map(({ question, answer }) => ({
        "@type": "Question",
        name: question,
        acceptedAnswer: { "@type": "Answer", text: toPlainAnswer(answer) },
      })),
    },
  ],
});

interface ComparisonJsonLdInput {
  /** Absolute URL of this page in this language. */
  readonly url: string;
  readonly locale: string;
  /** The visible breadcrumb trail, home first, this page last. */
  readonly breadcrumbs: readonly { name: string; url: string }[];
  /** The FAQ exactly as the page shows it. */
  readonly faq: readonly { question: string; answer: string }[];
}

/** Breadcrumb and FAQ structured data for a comparison page (#123). */
export const buildComparisonJsonLd = ({
  url,
  locale,
  breadcrumbs,
  faq,
}: ComparisonJsonLdInput) => {
  const breadcrumbList = {
    "@type": "BreadcrumbList",
    "@id": `${url}#breadcrumb`,
    itemListElement: breadcrumbs.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: crumb.url,
    })),
  };
  const faqPage = {
    "@type": "FAQPage",
    "@id": `${url}#faq`,
    url,
    inLanguage: locale,
    mainEntity: faq.map(({ question, answer }) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: { "@type": "Answer", text: toPlainAnswer(answer) },
    })),
  };

  return {
    "@context": "https://schema.org",
    "@graph": [breadcrumbList, faqPage] as const,
  };
};
