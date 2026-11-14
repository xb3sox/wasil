import { afterEach, describe, expect, it, vi } from "vitest";
import { buildCsp } from "@/lib/csp";

/**
 * ISSUE-009 unit pins — the CSP contract after the middleware move:
 *  - PRODUCTION: script-src = 'self' 'nonce-…' 'strict-dynamic'; NO
 *    'unsafe-inline' in script-src; 'unsafe-eval' gone.
 *  - DEV: 'self' 'unsafe-inline' 'unsafe-eval' (byte-identical DX — D18).
 *  - BOTH: frame-ancestors ABSENT by default (ISSUE-025 correction — the
 *    platform preview embeds cross-origin; opt-in via EMBED_FRAME_ANCESTORS,
 *    e.g. "'self'"); style-src keeps its hosts (byte-identical to the old
 *    next.config entry); connect-src gains sentry only when DSN set.
 * buildCsp reads process.env.NODE_ENV at call time — stubbed per test.
 */
describe("buildCsp (ISSUE-009)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("production: nonce + strict-dynamic, no unsafe-inline/unsafe-eval in script-src", () => {
    vi.stubEnv("NODE_ENV", "production");
    const csp = buildCsp("TESTNONCE123");
    expect(csp).toContain("script-src 'self' 'nonce-TESTNONCE123' 'strict-dynamic'");
    const scriptPart = csp.split(";").map((d) => d.trim()).find((d) => d.startsWith("script-src"))!;
    expect(scriptPart).not.toContain("unsafe-inline");
    expect(scriptPart).not.toContain("unsafe-eval");
  });

  it("dev: permissive script-src byte-identical to the old config", () => {
    vi.stubEnv("NODE_ENV", "development");
    const csp = buildCsp("x");
    expect(csp).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
  });

  it("both modes: frame-ancestors opt-in — absent by default, present when EMBED_FRAME_ANCESTORS is set", () => {
    for (const env of ["production", "development"] as const) {
      vi.stubEnv("NODE_ENV", env);
      delete process.env.EMBED_FRAME_ANCESTORS;
      let csp = buildCsp("x");
      expect(csp).not.toContain("frame-ancestors"); // default stays embeddable
      vi.stubEnv("EMBED_FRAME_ANCESTORS", "'self'");
      csp = buildCsp("x");
      expect(csp).toContain("frame-ancestors 'self'");
      vi.unstubAllEnvs();
      vi.stubEnv("NODE_ENV", env);
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("style-src 'self' 'unsafe-inline' https://fonts.googleapis.com");
      expect(csp).toContain("font-src 'self' data: https://fonts.gstatic.com");
      expect(csp).toContain("img-src 'self' data: blob: https:");
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("base-uri 'self'");
      expect(csp).toContain("form-action 'self'");
      expect(csp).toContain("frame-src 'self'");
      expect(csp).toContain("connect-src 'self'");
      vi.unstubAllEnvs();
    }
  });

  it("connect-src gains sentry only when the DSN env is set", () => {
    vi.stubEnv("NODE_ENV", "production");
    const csp = buildCsp("x");
    expect(csp).not.toContain("sentry.io"); // DSN unset in the test env
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://x@sentry.io/1");
    expect(buildCsp("x")).toContain("https://*.sentry.io");
  });
});
