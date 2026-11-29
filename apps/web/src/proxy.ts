import { i18nRouter } from "next-i18n-router";

import { config as i18nConfig, resolveLocale } from "@workspace/i18n";

import { appConfig } from "~/config/app";

import env from "../env.config";

import type { NextRequest } from "next/server";

const defaultLocale =
  appConfig.locale || env.DEFAULT_LOCALE || i18nConfig.defaultLocale;

// Every locale has its own URL prefix (`/ar`, `/en`); `/` and unprefixed paths
// redirect to the resolved locale: cookie, then Accept-Language, then default.
// A URL prefix always wins and re-syncs the cookie (serverSetCookie: "always").
export const proxy = (request: NextRequest) =>
  i18nRouter(request, {
    locales: i18nConfig.locales,
    defaultLocale,
    prefixDefault: true,
    localeCookie: i18nConfig.cookie,
    serverSetCookie: "always",
    localeDetector: (req) =>
      resolveLocale({
        acceptLanguage: req.headers.get("accept-language"),
        locales: i18nConfig.locales,
        defaultLocale,
      }),
  });

export const config = {
  matcher: "/((?!api|static|_next|.*[.]).*)",
  unstable_allowDynamic: ["**/node_modules/lodash*/**/*.js"],
};
