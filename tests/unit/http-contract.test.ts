import { describe, expect, it } from "vitest";
import { API_ERROR_CODES } from "@/lib/types";
import { handleApiError, HttpError } from "@/lib/server/http";
import { withRequestScope } from "../setup/next-context";

/**
 * ISSUE-031 unit suite — the API error contract funnel (QA-5).
 * Pins src/lib/server/http.ts:186-207 (handleApiError + injectRequestId) and
 * the frozen API_ERROR_CODES table in src/lib/types.ts:430-441:
 *  - HttpError ≥500: the response body's details gain `requestId` (grep-able
 *    against dev.log) and the id is echoed on the `x-request-id` header —
 *    logged id and echoed id can never diverge (http.ts:179-185).
 *  - HttpError 4xx: `details` passes through UNTOUCHED (tests pin zod issue
 *    arrays) — no requestId injection; the header echo still applies.
 *  - Unknown thrown Error → 500 INTERNAL with the Arabic generic message —
 *    the thrown error's own message/details never leak into the body.
 *  - Inbound `x-request-id` is sanitized (logger.ts:47 charset) and echoed;
 *    an invalid/absent id yields a fresh UUID.
 *  - API_ERROR_CODES is pinned to its FULL current value set — any addition,
 *    removal or value change must update this pin consciously.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ErrorBody {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}

async function bodyOf(res: Response): Promise<ErrorBody> {
  return (await res.json()) as ErrorBody;
}

describe("API_ERROR_CODES (types.ts:430-441) — frozen contract", () => {
  it("is exactly the known set — drift (add/remove/rename/revalue) fails loudly", () => {
    expect(Object.entries(API_ERROR_CODES)).toEqual([
      ["UNAUTHORIZED", "UNAUTHORIZED"],
      ["FORBIDDEN", "FORBIDDEN"],
      ["NOT_FOUND", "NOT_FOUND"],
      ["VALIDATION", "VALIDATION"],
      ["RATE_LIMIT", "RATE_LIMIT"],
      ["TWO_FA_REQUIRED", "TWO_FA_REQUIRED"],
      ["QUOTA", "QUOTA_EXCEEDED"],
      ["CONFLICT", "CONFLICT"],
      ["INTERNAL", "INTERNAL"],
      ["EXTERNAL", "EXTERNAL_DEPENDENCY"],
    ]);
  });

  it("exposes every code the guard/http funnels and engine reference by value", () => {
    // guard.ts 401/403/404, ratelimit 429, quota 429, sse catch-all 500 —
    // asserted as string VALUES because consumers branch on the wire value.
    expect(Object.values(API_ERROR_CODES)).toEqual(
      expect.arrayContaining([
        "UNAUTHORIZED",
        "FORBIDDEN",
        "NOT_FOUND",
        "VALIDATION",
        "RATE_LIMIT",
        "QUOTA_EXCEEDED",
        "INTERNAL",
      ]),
    );
  });
});

describe("handleApiError (http.ts:186-207) — 5xx bodies carry the requestId", () => {
  it("injects requestId into details for an HttpError 500, and echoes it on x-request-id", async () => {
    const res = await handleApiError(
      new HttpError(API_ERROR_CODES.INTERNAL, "db explode", 500, { scope: "turn" }),
    );
    expect(res.status).toBe(500);
    const body = await bodyOf(res);
    expect(body.code).toBe("INTERNAL");
    expect(body.message).toBe("db explode");
    const rid = (body.details as { requestId: string }).requestId;
    expect(rid).toMatch(UUID_RE);
    expect((body.details as Record<string, unknown>).scope).toBe("turn"); // original details kept
    expect(res.headers.get("x-request-id")).toBe(rid);
  });

  it("a details-less HttpError 500 gets details = { requestId } exactly", async () => {
    const res = await handleApiError(new HttpError("INTERNAL", "boom", 500));
    const body = await bodyOf(res);
    expect(body.details).toEqual({ requestId: expect.stringMatching(UUID_RE) });
    expect(body.details).toMatchObject({ requestId: res.headers.get("x-request-id") });
  });

  it("an unknown thrown Error → 500 INTERNAL with the Arabic generic message, never the thrown one", async () => {
    const res = await handleApiError(new Error("SECRET-INTERNALS must not leak"));
    expect(res.status).toBe(500);
    const body = await bodyOf(res);
    expect(body.code).toBe(API_ERROR_CODES.INTERNAL);
    expect(body.message).toBeTruthy();
    expect(body.message).not.toContain("SECRET-INTERNALS"); // generic message only
    const rid = (body.details as { requestId: string }).requestId;
    expect(rid).toMatch(UUID_RE);
    expect(res.headers.get("x-request-id")).toBe(rid);
  });
});

describe("handleApiError — 4xx pass-through (details untouched)", () => {
  it("keeps 4xx details exactly as thrown (no requestId mutation), header still echoed", async () => {
    const zodLike = [{ path: ["message"], code: "too_small" }];
    const res = await handleApiError(
      new HttpError(API_ERROR_CODES.VALIDATION, "Validation failed", 400, zodLike),
    );
    expect(res.status).toBe(400);
    const body = await bodyOf(res);
    expect(body.code).toBe("VALIDATION");
    expect(body.message).toBe("Validation failed");
    expect(body.details).toEqual(zodLike); // byte-for-byte pass-through
    expect(JSON.stringify(body)).not.toContain("requestId");
    expect(res.headers.get("x-request-id")).toMatch(UUID_RE); // echo still set
  });
});

describe("handleApiError — inbound x-request-id resolution", () => {
  it("echoes a sanitized inbound id verbatim across body and header", async () => {
    const res = await withRequestScope({ "x-request-id": "test-req_42" }, () =>
      handleApiError(new HttpError(API_ERROR_CODES.NOT_FOUND, "missing", 404)),
    );
    expect(res.headers.get("x-request-id")).toBe("test-req_42");
    const body = await bodyOf(res);
    expect(body.code).toBe("NOT_FOUND");
    expect(JSON.stringify(body)).not.toContain("requestId"); // still a 4xx body
  });

  it("replaces an INVALID inbound id with a fresh UUID (charset gate, logger.ts:47)", async () => {
    const res = await withRequestScope({ "x-request-id": "bad id!! <inject>" }, () =>
      handleApiError(new HttpError(API_ERROR_CODES.FORBIDDEN, "no", 403)),
    );
    const echoed = res.headers.get("x-request-id") as string;
    expect(echoed).toMatch(UUID_RE);
    expect(echoed).not.toContain(" ");
  });
});
