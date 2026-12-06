import { notFound } from "next/navigation";

import { comparisons, getComparison, localize } from "@workspace/cms";

import { pathsConfig } from "~/config/paths";
import { getMetadata } from "~/lib/metadata";
import { ComparisonPage } from "~/modules/marketing/compare/comparison";

interface PageParams {
  params: Promise<{
    slug: string;
    locale: string;
  }>;
}

/** A competitor alternative: the sourced facts plus steps to move (#123). */
export default async function Page({ params }: PageParams) {
  const { slug, locale } = await params;
  const comparison = getComparison(slug);

  if (!comparison) {
    return notFound();
  }

  return (
    <ComparisonPage
      comparison={comparison}
      kind="alternatives"
      locale={locale}
    />
  );
}

export function generateStaticParams() {
  return comparisons.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: PageParams) {
  const { slug, locale } = await params;
  const comparison = getComparison(slug);

  if (!comparison) {
    return notFound();
  }

  return getMetadata({
    title: localize(comparison.alternatives.title, locale),
    description: localize(comparison.alternatives.description, locale),
    canonical: pathsConfig.marketing.alternatives(comparison.slug),
  })({ params });
}
