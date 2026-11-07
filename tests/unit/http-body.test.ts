import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, parseBody } from "@/lib/server/http";

/**
 * ISSUE-031 unit suite — request-body hardening gate.
 * Pins: src/lib/server/http.ts:87-123 (parseBody): JSON-only content type →
 * 415 "Unsupported Media Type"; 1MB byte cap → 413 both via content-length
 * AND via the bounded chunked reader (http.ts:63-85); malformed JSON → 400;
 * zod failures → 400 VALIDATION with issue details.
 */

const schema = z.object({ name: z.string() });
const URL = "http://localhost:3000/api/test";

const request = (init: { headers?: Record<string, string>; body?: string }) =>
  new NextRequest(URL, {
    method: "POST",
    headers: init.headers,
    body: init.body,
  });

describe("parseBody (http.ts:87)", () => {
  it("parses a valid JSON body", async () => {
    const parsed = await parseBody(
      request({ headers: { "content-type": "application/json" }, body: '{"name":"واصل"}' }),
      schema,
    );
    expect(parsed).toEqual({ name: "واصل" });
  });

  it("rejects non-JSON content types with 415 — cross-site simple requests never reach the parser", async () => {
    await expect(
      parseBody(
        request({ headers: { "content-type": "text/plain" }, body: '{"name":"x"}' }),
        schema,
      ),
    ).rejects.toMatchObject({ status: 415, code: "VALIDATION" });
  });

  it("rejects a content-length over the 1MB cap with 413 BEFORE buffering", async () => {
    await expect(
      parseBody(
        request({
          headers: { "content-type": "application/json", "content-length": String(1024 * 1024 + 1) },
          body: '{"name":"x"}',
        }),
        schema,
      ),
    ).rejects.toMatchObject({ status: 413, code: "VALIDATION" });
  });

  it("enforces the byte cap during chunked streaming (no content-length header)", async () => {
    // 1MB+ payload without a content-length header → the bounded reader
    // (http.ts:63-85) must cut the stream mid-flight.
    const huge = JSON.stringify({ name: "x".repeat(1024 * 1024 + 64) });
    const streamed = request({ headers: { "content-type": "application/json" }, body: huge });
    // Precondition: undici really omitted content-length — otherwise this
    // test silently degrades to the header-branch above while still passing.
    expect(streamed.headers.get("content-length")).toBeNull();
    await expect(parseBody(streamed, schema)).rejects.toMatchObject({ status: 413, code: "VALIDATION" });
  });

  it("rejects malformed JSON with 400", async () => {
    await expect(
      parseBody(
        request({ headers: { "content-type": "application/json" }, body: "{broken" }),
        schema,
      ),
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION" });
  });

  it("surfaces zod issues as 400 VALIDATION details", async () => {
    try {
      await parseBody(
        request({ headers: { "content-type": "application/json" }, body: '{"name":42}' }),
        schema,
      );
      expect.unreachable("must throw");
    } catch (e) {
      const err = e as HttpError;
      expect(err.status).toBe(400);
      expect(err.code).toBe("VALIDATION");
      expect(Array.isArray(err.details)).toBe(true);
    }
  });

  it("treats a chunked empty body as an empty object (bodyless POST contract)", async () => {
    const parsed = await parseBody(
      request({ headers: { "content-type": "application/json" }, body: "" }),
      z.object({}).optional().default({}),
    );
    expect(parsed).toEqual({});
  });
});
