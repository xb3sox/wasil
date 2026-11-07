import { describe, expect, it } from "vitest";
import { assertSameOrigin, HttpError } from "@/lib/server/http";
import { PATCH as teamRolePATCH } from "@/app/api/team/role/route";
import {
  authHeaders,
  buildRequest,
  callRoute,
  jsonOf,
  seedMembership,
  seedOrg,
  seedSessionFor,
  seedUser,
  uniq,
  uniqueIp,
} from "./helpers";
import { withRequestScope } from "../setup/next-context";

/**
 * ISSUE-031 integration suite — CSRF same-origin proof.
 * Pins: src/lib/server/http.ts:21-37 (assertSameOrigin) enforced for every
 * cookie-authenticated route via guard.ts:62 (requireAuth) / guard.ts:98
 * (requireUser). Behavior: Sec-Fetch-Site wins when present; a present
 * Origin must match the (gateway-aware) host; missing BOTH headers =
 * non-browser client → allowed; anything else → 403 FORBIDDEN.
 */

/** Awaits rejection and returns the HttpError — fail loudly if it resolves. */
async function expectHttpError(p: Promise<unknown>): Promise<HttpError> {
  try {
    await p;
  } catch (e) {
    return e as HttpError;
  }
  throw new Error("[tests] expected the promise to reject with HttpError");
}

function expectForbidden(err: HttpError) {
  expect(err).toBeInstanceOf(HttpError);
  expect(err.status).toBe(403);
  expect(err.code).toBe("FORBIDDEN");
  expect(err.message).toBe("Cross-site request blocked");
}

describe("assertSameOrigin — header matrix (http.ts:21-37)", () => {
  it("allows non-browser clients (no sec-fetch-site, no origin)", async () => {
    await withRequestScope({}, () => expect(assertSameOrigin()).resolves.toBeUndefined());
  });

  it("allows browser same-origin / same-site / none fetch-site values", async () => {
    for (const site of ["same-origin", "same-site", "none"]) {
      await withRequestScope({ "sec-fetch-site": site }, () =>
        expect(assertSameOrigin()).resolves.toBeUndefined(),
      );
    }
  });

  it("blocks cross-site fetch-site with 403", async () => {
    const err = await expectHttpError(
      withRequestScope({ "sec-fetch-site": "cross-site" }, () => assertSameOrigin()),
    );
    expectForbidden(err);
  });

  it("allows an Origin matching the host (gateway-aware via x-forwarded-host)", async () => {
    await withRequestScope(
      { origin: "https://app.wasil.sa", "x-forwarded-host": "app.wasil.sa" },
      () => expect(assertSameOrigin()).resolves.toBeUndefined(),
    );
  });

  it("allows an Origin matching a plain host header", async () => {
    await withRequestScope({ origin: "http://localhost:3000", host: "localhost:3000" }, () =>
      expect(assertSameOrigin()).resolves.toBeUndefined(),
    );
  });

  it("blocks a mismatched Origin with 403", async () => {
    const err = await expectHttpError(
      withRequestScope(
        { origin: "https://evil.example", "x-forwarded-host": "app.wasil.sa" },
        () => assertSameOrigin(),
      ),
    );
    expectForbidden(err);
  });

  it("blocks malformed origins (fail closed)", async () => {
    const err = await expectHttpError(
      withRequestScope({ origin: "not-a-url", host: "localhost:3000" }, () => assertSameOrigin()),
    );
    expectForbidden(err);
  });
});

describe("CSRF enforced end-to-end on a guarded route (guard.ts:62)", () => {
  it("cross-site POST to /api/team/role → 403 BEFORE any auth/DB work", async () => {
    const ip = uniqueIp();
    const res = await callRoute(
      teamRolePATCH,
      buildRequest("/api/team/role", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-real-ip": ip },
        body: JSON.stringify({ membershipId: uniq("m"), role: "VIEWER" }),
      }),
      // Attacker's browser sends the cookie but the fetch-site header betrays it.
      { scopeHeaders: { "sec-fetch-site": "cross-site" } },
    );
    expect(res.status).toBe(403);
    const body = await jsonOf(res);
    expect(body.code).toBe("FORBIDDEN");
    expect(body.message).toBe("Cross-site request blocked");
  });

  it("same-origin POST with a real session passes CSRF and reaches route logic (404 for unknown member)", async () => {
    const org = await seedOrg();
    const user = await seedUser();
    await seedMembership(user.id, org.id, "ADMIN");
    const token = await seedSessionFor(user.id);
    const ip = uniqueIp();

    const res = await callRoute(
      teamRolePATCH,
      buildRequest("/api/team/role", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ membershipId: uniq("missing"), role: "VIEWER" }),
      }),
      { scopeHeaders: authHeaders(token, org.id, ip) },
    );
    expect(res.status).toBe(404);
    const body = await jsonOf(res);
    expect(body.code).toBe("NOT_FOUND");
  });
});
