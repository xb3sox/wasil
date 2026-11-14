import { NextRequest, NextResponse } from "next/server";
import { buildCsp } from "@/lib/csp";

/**
 * Per-request CSP nonce middleware (ISSUE-009).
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
 * docs/embedding.md.
 *
 * Matcher covers every app page and API route; only Next's immutable static
 * assets are excluded (they execute nothing themselves, and skipping them
 * keeps the middleware off the hot asset path).
 */
export async function middleware(request: NextRequest) {
  // 16 random bytes → base64: 128 bits of entropy (issue req 1). Web Crypto
  // getRandomValues is the edge-runtime-safe source.
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const nonce = btoa(String.fromCharCode(...bytes));

  const csp = buildCsp(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    // Skip Next's immutable internals; everything else (pages, /api, /chat,
    // public files) is covered — no app page is left unprotected.
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};

// Locally verify the middleware file parses + the CSP contract holds:
//   bun -e 'import("./src/lib/csp.ts").then(m => console.log(m.buildCsp("TESTNONCE")))'

