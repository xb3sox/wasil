import { I18nNamespaces, loadLocaleResources } from "@workspace/i18n";

import { getLocale } from "~/lib/i18n";

import type { config } from "@workspace/i18n";

interface SegmentTranslationsProps {
  readonly children: React.ReactNode;
  readonly namespaces: readonly (typeof config.namespaces)[number][];
}

/** Ships a route segment's translation namespaces on top of the root ones. */
export const SegmentTranslations = async ({
  children,
  namespaces,
}: SegmentTranslationsProps) => {
  const resources = await loadLocaleResources(await getLocale(), namespaces);

  return <I18nNamespaces resources={resources}>{children}</I18nNamespaces>;
};
