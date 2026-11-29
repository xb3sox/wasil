import { Hono } from "hono";
import { describe, expect, it } from "vitest";

import {
  API_CONTENT_SECURITY_POLICY,
  apiSecurityHeaders,
} from "../security-headers";

const app = new Hono()
  .basePath("/api")
  .use(apiSecurityHeaders)
  .get("/status", (c) => c.html("<!doctype html><p>status</p>"))
  .get("/ok", (c) => c.json({ ok: true }))
  .get("/redirect", () => Response.redirect("https://example.com/", 302))
  .get("/boom", () => {
    throw new Error("boom");
  })
  .onError((_, c) => c.json({ error: true }, 500));

describe("apiSecurityHeaders", () => {
  it.each(["/api/ok", "/api/redirect", "/api/boom", "/api/missing"])(
    "sets a no-content, no-framing CSP on %s",
    async (path) => {
      const res = await app.request(path);

      expect(res.headers.get("content-security-policy")).toBe(
        API_CONTENT_SECURITY_POLICY,
      );
      expect(API_CONTENT_SECURITY_POLICY).toBe(
        "default-src 'none'; frame-ancestors 'none'",
      );
      expect(res.headers.get("x-frame-options")).toBe("DENY");
    },
  );

  it("only denies framing on the status dashboard, which loads scripts", async () => {
    const res = await app.request("/api/status");

    expect(res.headers.get("content-security-policy")).toBe(
      "frame-ancestors 'none'",
    );
    expect(res.headers.get("x-frame-options")).toBe("DENY");
  });
});
