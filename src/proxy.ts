import { NextRequest, NextResponse } from "next/server";
import { buildCsp } from "@/lib/csp";

/** UI-language cookie — same name/attributes as i18n's setLang writes it. */
const LANG_COOKIE = "wasil_lang";

/** Page navigations only: /api, /_next and extension-bearing (static file)
 * paths never participate in language negotiation. */
function isPagePath(pathname: string): boolean {
  if (pathname.startsWith("/api") || pathname.startsWith("/_next")) return false;
  return !/\.[^/]+$/.test(pathname);
}

/** First-visit Accept-Language negotiation: TRUE only when NO language cookie
 * is saved AND the browser's primary language tag (first list entry, before
 * "-", case-insensitive) is exactly "en". Everything else — "ar", "fr", "*",
 * a missing header — falls through to the Arabic default. */
function wantsEnglish(request: NextRequest): boolean {
  if (request.cookies.get(LANG_COOKIE)?.value) return false; // preference saved
  const header = request.headers.get("accept-language");
  if (!header) return false;
  const primary = header.split(",")[0]?.split(";")[0]?.trim().toLowerCase();
  return primary?.split("-")[0] === "en";
}

/**
 * Per-request CSP nonce proxy (ISSUE-009; renamed middleware→proxy per the
 * Next.js 16 convention — ISSUE-119).
 *
 * Generates a fresh 128-bit nonce per request, builds the CSP via
 * src/lib/csp.ts, and sets it BOTH on the request headers (Next.js reads the
 * CSP there and stamps its inline bootstrap scripts with the nonce
 * automatically — no manual threading needed) and on the response. The
 * `x-nonce` request header mirrors the documented pattern for any future
 * first-party inline script (it would read it via headers()).
 *
 * Edge runtime: Web Crypto only (no node:crypto — issue requirement).
 * frame-ancestors: opt-in via EMBED_FRAME_ANCESTORS — ABSENT by default
 * because the platform preview panel embeds this app cross-origin
 * (measured: 'self' broke the live preview). Policy record:
 * root SECURITY.md §8 (threat model).
 *
 * Language negotiation (global readiness): on a visitor's FIRST page view
 * (no wasil_lang cookie) an English Accept-Language gets `wasil_lang=en`
 * set on both the forwarded request and the response — the same cookie the
 * client-side toggle writes, with the same attributes. Anything else keeps
 * the Arabic default.
 *
 * Matcher covers every app page and API route; only Next's immutable static
 * assets are excluded (they execute nothing themselves, and skipping them
 * keeps the proxy off the hot asset path).
 */
export default async function proxy(request: NextRequest) {
  // 16 random bytes → base64: 128 bits of entropy (issue req 1). Web Crypto
  // getRandomValues is the edge-runtime-safe source.
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const nonce = btoa(String.fromCharCode(...bytes));

  const csp = buildCsp(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  // First-visit EN negotiation: stamp `wasil_lang=en` on the FORWARDED request
  // (this same SSR pass reads it via cookies() — EN renders first try, no AR
  // flash) and mirror it as a Set-Cookie on the response.
  const negotiateEn = isPagePath(request.nextUrl.pathname) && wantsEnglish(request);
  if (negotiateEn) {
    const cookie = requestHeaders.get("cookie");
    requestHeaders.set("cookie", cookie ? `${cookie}; ${LANG_COOKIE}=en` : `${LANG_COOKIE}=en`);
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  if (negotiateEn) {
    // Same attributes the client toggle uses (i18n/index.tsx setLang).
    response.cookies.set(LANG_COOKIE, "en", { path: "/", maxAge: 31536000, sameSite: "lax" });
  }
  return response;
}

export const config = {
  matcher: [
    // Skip Next's immutable internals; everything else (pages, /api, /chat,
    // public files) is covered — no app page is left unprotected.
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};

// Locally verify the proxy file parses + the CSP contract holds:
//   bun -e 'import("./src/lib/csp.ts").then(m => console.log(m.buildCsp("TESTNONCE")))'

