import { i18nRouter } from "next-i18n-router";
import { NextRequest } from "next/server";

import { config as i18nConfig, resolveLocale } from "@workspace/i18n";

import { appConfig } from "~/config/app";
import { buildCsp, createNonce, isEmbeddablePath } from "~/lib/security";

import env from "../env.config";

const defaultLocale =
  appConfig.locale || env.DEFAULT_LOCALE || i18nConfig.defaultLocale;

const CSP_HEADER = env.CSP_REPORT_ONLY
  ? "Content-Security-Policy-Report-Only"
  : "Content-Security-Policy";

// Every locale has its own URL prefix (`/ar`, `/en`); `/` and unprefixed paths
// redirect to the resolved locale: cookie, then Accept-Language, then default.
// A URL prefix always wins and re-syncs the cookie (serverSetCookie: "always").
//
// Each page request also gets a fresh nonce CSP. It goes on the forwarded
// request (Next reads the nonce from it and stamps its own scripts; `x-nonce`
// is for scripts we render) and on the response.
export const proxy = (request: NextRequest) => {
  const nonce = createNonce();
  const embeddable = isEmbeddablePath(
    request.nextUrl.pathname,
    i18nConfig.locales,
  );
  const csp = buildCsp({
    nonce,
    isDev: process.env.NODE_ENV === "development",
    embeddable,
    env: process.env,
  });

  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set(CSP_HEADER, csp);

  // i18nRouter forwards the headers of the request it is given. Only the
  // headers matter here; the original body still reaches the route.
  const response = i18nRouter(new NextRequest(request.url, { headers }), {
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

  response.headers.set(CSP_HEADER, csp);
  // Also enforced while the CSP is Report-Only. Dotted paths, which skip the
  // proxy, get it from next.config.ts (FRAME_DENY_SOURCE).
  if (!embeddable) response.headers.set("X-Frame-Options", "DENY");
  return response;
};

export const config = {
  // Static files by extension are skipped (FRAME_DENY_SOURCE covers them);
  // any other dotted path can still render a page, so it gets the CSP.
  matcher:
    "/((?!api|static|_next|.*[.](?:js|css|map|json|txt|xml|webmanifest|ico|png|jpe?g|gif|svg|webp|avif|woff2?)$).*)",
  unstable_allowDynamic: ["**/node_modules/lodash*/**/*.js"],
};
