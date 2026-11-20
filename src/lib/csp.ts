/**
 * CSP builder (ISSUE-009) — single source for the Content-Security-Policy
 * header, consumed by src/proxy.ts (which owns the header now) and
 * pinned by tests/unit/csp.test.ts.
 *
 * Shape (verbatim policy from the old next.config.ts headers() entry):
 * - dev  → script-src 'self' 'unsafe-inline' 'unsafe-eval' (byte-identical
 *   DX, dev watchdog D18 untouched; 'unsafe-eval' is only needed by the
 *   Next dev overlay / react-refresh).
 * - prod → script-src 'self' 'nonce-<n>' 'strict-dynamic' — 'unsafe-inline'
 *   DROPPED. Next.js reads the CSP from the middleware request headers and
 *   stamps its inline bootstrap scripts with the nonce automatically
 *   (documented Next 16 pattern); 'strict-dynamic' propagates the nonce to
 *   scripts the bootstrap loads. Host allowlists are useless under
 *   'strict-dynamic', so script-src lists nothing else (issue req 2/pitfall).
 * - frame-ancestors: OPT-IN via EMBED_FRAME_ANCESTORS (ISSUE-025 correction).
 *   MEASURED OUTCOME (2026-11-07): the deployment platform's preview panel
 *   embeds the app from a DIFFERENT origin — shipping `frame-ancestors
 *   'self'` broke the live preview (blank frame). The original
 *   next.config.ts comment was right: this app is intentionally embeddable
 *   by the platform. Enforcement is therefore deployment-configurable:
 *   set EMBED_FRAME_ANCESTORS="'self'" (or "'none'", or an origin list) in
 *   environments that can guarantee no cross-origin platform embed;
 *   leave unset (default) to stay embeddable. Policy record:
 *   root SECURITY.md §8 (threat model).
 */
export function buildCsp(nonce: string): string {
  const isProd = process.env.NODE_ENV === "production";
  const scriptSrc = isProd
    ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`
    : // F-04 (audit): 'unsafe-eval' is only required by the Next.js dev
      // overlay/react-refresh — production drops it with 'unsafe-inline'.
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'";
  const directives = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "connect-src 'self'" + (process.env.NEXT_PUBLIC_SENTRY_DSN ? " https://*.sentry.io" : ""),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-src 'self'",
  ];
  // Opt-in framing enforcement (see header comment). Read at call time so
  // deployments can flip it without a code change; never defaulted — the
  // default MUST stay embeddable (the platform preview depends on it).
  const frameAncestors = process.env.EMBED_FRAME_ANCESTORS?.trim();
  if (frameAncestors) directives.push(`frame-ancestors ${frameAncestors}`);
  return directives.join("; ");
}
