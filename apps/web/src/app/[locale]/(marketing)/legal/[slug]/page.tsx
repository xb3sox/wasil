import { notFound } from "next/navigation";

import {
  CollectionType,
  ContentStatus,
  getContentItemBySlug,
  getContentItems,
} from "@workspace/cms";
import { Alert, AlertDescription, AlertTitle } from "@workspace/ui-web/alert";

import { pathsConfig } from "~/config/paths";
import { getContentLocales } from "~/lib/content-locales";
import { getTranslation } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import { Mdx } from "~/modules/common/mdx";
import {
  Section,
  SectionBadge,
  SectionDescription,
  SectionHeader,
  SectionTitle,
} from "~/modules/marketing/layout/section";

interface PageParams {
  params: Promise<{
    slug: string;
    locale: string;
  }>;
}

/**
 * Published text wins; a draft (awaiting counsel) is still served, but with a
 * visible banner and `noindex`. Drafts stay out of the sitemap and hreflang.
 */
const getLegalItem = (slug: string, locale: string) =>
  getContentItemBySlug({
    collection: CollectionType.LEGAL,
    slug,
    locale,
  }) ??
  getContentItemBySlug({
    collection: CollectionType.LEGAL,
    slug,
    locale,
    status: ContentStatus.DRAFT,
  });

export default async function Page({ params }: PageParams) {
  const { slug, locale } = await params;
  const item = getLegalItem(slug, locale);

  if (!item) {
    return notFound();
  }

  const { t } = await getTranslation({ ns: "common", locale });
  const updatedAt = new Date(item.lastModifiedAt);

  return (
    <Section>
      <SectionHeader>
        <SectionBadge>{t("legal.label")}</SectionBadge>
        <SectionTitle as="h1">{item.title}</SectionTitle>
        <SectionDescription>{item.description}</SectionDescription>
        <p className="text-muted-foreground text-sm">
          {t("legal.updated")}{" "}
          <time dateTime={updatedAt.toISOString()}>
            {new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(
              updatedAt,
            )}
          </time>
        </p>
      </SectionHeader>
      {item.status === ContentStatus.DRAFT && (
        <Alert role="note" variant="primary" className="mx-auto max-w-3xl">
          <AlertTitle>{t("legal.draft.title")}</AlertTitle>
          <AlertDescription>{t("legal.draft.description")}</AlertDescription>
        </Alert>
      )}
      <Mdx mdx={item.mdx} />
    </Section>
  );
}

export function generateStaticParams() {
  const slugs = [ContentStatus.PUBLISHED, ContentStatus.DRAFT].flatMap(
    (status) =>
      getContentItems({ collection: CollectionType.LEGAL, status }).items.map(
        ({ slug }) => slug,
      ),
  );
  return [...new Set(slugs)].map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageParams) {
  const { slug, locale } = await params;
  const item = getLegalItem(slug, locale);

  if (!item) {
    return notFound();
  }

  return getMetadata({
    title: item.title,
    description: item.description,
    canonical: pathsConfig.marketing.legal(item.slug),
    availableIn: getContentLocales(CollectionType.LEGAL, item.slug),
    robots: item.status === ContentStatus.DRAFT ? "noindex" : undefined,
  })({ params });
}
