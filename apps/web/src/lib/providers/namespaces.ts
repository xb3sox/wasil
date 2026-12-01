import { config } from "@workspace/i18n";

type TranslationNamespace = (typeof config.namespaces)[number];

/**
 * Translation namespaces shipped to the browser, per route segment. Every
 * namespace a client component reads (useTranslation, "ns:key" literals) must
 * be listed for the segment it renders in: `namespaces.test.ts` checks the
 * marketing segment and the root layout statically.
 */
export const ROOT_NAMESPACES = [
  "common",
] as const satisfies readonly TranslationNamespace[];

export const MARKETING_NAMESPACES = [
  "marketing",
] as const satisfies readonly TranslationNamespace[];

/** Signed-in and utility routes keep every namespace, as before. */
export const APP_NAMESPACES: readonly TranslationNamespace[] =
  config.namespaces.filter(
    (namespace) => !(ROOT_NAMESPACES as readonly string[]).includes(namespace),
  );
