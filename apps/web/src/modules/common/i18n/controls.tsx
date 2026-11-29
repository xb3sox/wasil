"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback } from "react";

import { getPathname } from "@workspace/i18n";
import { LocaleCustomizer } from "@workspace/ui-web/i18n";

import { setLocaleCookie } from "./actions";

import type { Locale } from "@workspace/i18n";

export const I18nControls = () => {
  const router = useRouter();
  const path = usePathname();

  const onChange = useCallback(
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

  return <LocaleCustomizer onChange={onChange} />;
};
