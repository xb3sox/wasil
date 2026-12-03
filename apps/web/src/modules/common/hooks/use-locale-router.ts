"use client";

import { useParams, useRouter } from "next/navigation";
import { useMemo } from "react";

import { localizeHref } from "@workspace/i18n";

/**
 * `useRouter` that keeps programmatic navigations in the page's own locale
 * (same rule as `TurboLink`). An unprefixed path would resolve through the
 * shared locale cookie and can land on another tab's language.
 */
export const useLocaleRouter = () => {
  const router = useRouter();
  const { locale } = useParams<{ locale?: string }>();

  return useMemo(
    () => ({
      ...router,
      push: (...[href, options]: Parameters<typeof router.push>) =>
        router.push(localizeHref(href, locale), options),
      replace: (...[href, options]: Parameters<typeof router.replace>) =>
        router.replace(localizeHref(href, locale), options),
      prefetch: (...[href, options]: Parameters<typeof router.prefetch>) =>
        router.prefetch(localizeHref(href, locale), options),
    }),
    [router, locale],
  );
};
