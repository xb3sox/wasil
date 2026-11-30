"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback } from "react";

import { getPathname } from "@workspace/i18n";
import { LocaleCustomizer } from "@workspace/ui-web/i18n";

import { setLocaleCookie } from "./actions";

import type { Locale } from "@workspace/i18n";

/**
 * Switches the language: stores the choice, then moves to the same page under
 * the other locale prefix so the URL and the cookie never disagree.
 */
export const useLocaleSwitch = () => {
  const router = useRouter();
  const path = usePathname();

  return useCallback(
    async (locale: Locale) => {
      await setLocaleCookie(locale);
      router.push(
        getPathname({
          locale,
          path,
        }),
      );
      router.refresh();
    },
    [path, router],
  );
};

export const I18nControls = () => {
  const onChange = useLocaleSwitch();

  return <LocaleCustomizer onChange={onChange} />;
};
