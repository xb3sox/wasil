import { Hono } from "hono";
import { describe, expect, it } from "vitest";

import {
  API_CONTENT_SECURITY_POLICY,
  apiSecurityHeaders,
  STATUS_PAGE_POLICY,
} from "../security-headers";

const app = new Hono()
  .basePath("/api")
  .use(apiSecurityHeaders)
  .get("/status", (c) => c.html("<!doctype html><p>status</p>"))
  .get("/status/api/metrics", (c) => c.json({ ok: true }))
  .get("/ok", (c) => c.json({ ok: true }))
  .get("/redirect", () => Response.redirect("https://example.com/", 302))
  .get("/boom", () => {
    throw new Error("boom");
  })
  .onError((_, c) => c.json({ error: true }, 500));

describe("apiSecurityHeaders", () => {
  it.each([
    "/api/ok",
    "/api/redirect",
    "/api/boom",
    "/api/missing",
    "/api/status/api/metrics",
  ])("sets a no-content, no-framing CSP on %s", async (path) => {
    const res = await app.request(path);

    expect(res.headers.get("content-security-policy")).toBe(
      API_CONTENT_SECURITY_POLICY,
    );
    expect(API_CONTENT_SECURITY_POLICY).toBe(
      "default-src 'none'; frame-ancestors 'none'",
    );
    expect(res.headers.get("x-frame-options")).toBe("DENY");
  });

  it("gives the status dashboard only what it loads, and no framing", async () => {
    const res = await app.request("/api/status");
    const csp = res.headers.get("content-security-policy");

    expect(csp).toBe(STATUS_PAGE_POLICY);
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(
      /script-src[^;]*https:\/\/cdn\.jsdelivr\.net(?:\/npm\/)?(?:;|\s)/,
    );
    expect(res.headers.get("x-frame-options")).toBe("DENY");
  });
});
