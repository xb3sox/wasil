import { describe, expect, it } from "vitest";
import { GET as sessionsGET } from "@/app/api/auth/sessions/route";
import { DELETE as sessionDELETE } from "@/app/api/auth/sessions/[id]/route";
import { db } from "@/lib/db";
import { SESSION_COOKIE, hashToken, newToken } from "@/lib/server/auth";
import { AUDIT_ACTIONS } from "@/lib/server/audit";
import {
  buildRequest,
  callRoute,
  jsonOf,
  seedSessionFor,
  seedUser,
  uniq,
} from "./helpers";

/**
 * ISSUE-046 item 2 — signed-in devices (session list + revoke) contract:
 *  - GET /api/auth/sessions is USER-scoped (requireUser, not requireAuth —
 *    sessions belong to the account, not a workspace) and returns only the
 *    caller's rows, with `current` true exactly for the caller's own token
 *    hash; tokenHash NEVER crosses the wire (hash-at-rest policy, auth.ts:87).
 *  - DELETE /api/auth/sessions/[id] revokes an OWN non-current row;
 *    a foreign id is the SAME 404 as an unknown id (no existence leak);
 *    revoking the CURRENT session goes through destroySession().
 *
 * ISSUE-013 (D30) pins the cookie-only auth contract: a VALID session token
 * in an `Authorization: Bearer` header authenticates NOTHING (the fallback
 * was removed) — the same token delivered as the wasil_session cookie still
 * authenticates.
 */

/** User-scoped routes need no x-active-org — requireUser ignores it. */
function userHeaders(token: string) {
  return { cookie: `${SESSION_COOKIE}=${token}`, "sec-fetch-site": "same-origin" };
}

const CHROME_WINDOWS_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

describe("GET /api/auth/sessions — user-scoped list", () => {
  it("returns ONLY the caller's rows, current=true for their own token, and never tokenHash", async () => {
    const userA = await seedUser();
    const tokenA = await seedSessionFor(userA.id);
    // A second device for A — with a UA so the device hint is pinned end-to-end.
    const otherToken = newToken();
    const other = await db.session.create({
      data: {
        tokenHash: hashToken(otherToken),
        userId: userA.id,
        expiresAt: new Date(Date.now() + 3_600_000),
        userAgent: CHROME_WINDOWS_UA,
      },
    });
    // Another user's live session — must never appear in A's list.
    const userB = await seedUser();
    const tokenB = await seedSessionFor(userB.id);
    const sessionB = await db.session.findUnique({ where: { tokenHash: hashToken(tokenB) } });

    const res = await callRoute(
      sessionsGET,
      buildRequest("/api/auth/sessions"),
      { scopeHeaders: userHeaders(tokenA) },
    );
    expect(res.status).toBe(200);
    const body = await jsonOf<{
      sessions: Array<{ id: string; createdAt: string; expiresAt: string; current: boolean; device: string }>;
    }>(res);

    const ownRows = await db.session.findMany({ where: { userId: userA.id } });
    expect(body.sessions).toHaveLength(ownRows.length);
    expect(body.sessions.map((s) => s.id).sort()).toEqual(ownRows.map((s) => s.id).sort());
    expect(body.sessions.some((s) => s.id === sessionB?.id)).toBe(false); // no cross-user leak

    const currentRows = body.sessions.filter((s) => s.current);
    expect(currentRows).toHaveLength(1);
    expect(currentRows[0].id).toBe(
      ownRows.find((r) => r.tokenHash === hashToken(tokenA))?.id,
    );
    expect(body.sessions.find((s) => s.id === other.id)?.current).toBe(false);
    expect(body.sessions.find((s) => s.id === other.id)?.device).toBe("Chrome · Windows");

    // Hash-at-rest: the raw token and its hash never cross the wire.
    const raw = JSON.stringify(body);
    expect(raw).not.toContain(tokenA);
    expect(raw).not.toContain(tokenB);
    expect(raw).not.toContain("tokenHash");
  });

  it("unauthenticated request → 401", async () => {
    const res = await callRoute(
      sessionsGET,
      buildRequest("/api/auth/sessions"),
      { scopeHeaders: { "sec-fetch-site": "same-origin" } },
    );
    expect(res.status).toBe(401);
    expect((await jsonOf(res)).code).toBe("UNAUTHORIZED");
  });
});

describe("DELETE /api/auth/sessions/[id] — revoke contract", () => {
  it("revokes an OWN non-current session (row deleted, current session survives, audited)", async () => {
    const user = await seedUser();
    const token = await seedSessionFor(user.id);
    const staleToken = newToken();
    const stale = await db.session.create({
      data: { tokenHash: hashToken(staleToken), userId: user.id, expiresAt: new Date(Date.now() + 3_600_000) },
    });

    const res = await callRoute(
      sessionDELETE,
      buildRequest(`/api/auth/sessions/${stale.id}`, { method: "DELETE" }),
      { scopeHeaders: userHeaders(token), params: { id: stale.id } },
    );
    expect(res.status).toBe(200);
    expect(await jsonOf(res)).toEqual({ ok: true });

    expect(await db.session.findUnique({ where: { id: stale.id } })).toBeNull();
    const own = await db.session.findFirst({ where: { userId: user.id } });
    expect(own?.tokenHash).toBe(hashToken(token)); // current session untouched

    const entry = await db.auditEvent.findFirst({
      where: { action: AUDIT_ACTIONS.AUTH_SESSION_REVOKE, resourceRef: stale.id, orgId: null },
    });
    expect(entry).not.toBeNull();
  });

  it("revoking the CURRENT session deletes the row (destroySession path)", async () => {
    const user = await seedUser();
    const token = await seedSessionFor(user.id);
    const current = await db.session.findUnique({ where: { tokenHash: hashToken(token) } });

    const res = await callRoute(
      sessionDELETE,
      buildRequest(`/api/auth/sessions/${current?.id}`, { method: "DELETE" }),
      { scopeHeaders: userHeaders(token), params: { id: current?.id ?? "" } },
    );
    expect(res.status).toBe(200);
    expect(await db.session.findUnique({ where: { id: current?.id ?? "" } })).toBeNull();
  });

  it("a FOREIGN user's session id → 404 NOT_FOUND without deleting (no existence leak)", async () => {
    const userA = await seedUser();
    const tokenA = await seedSessionFor(userA.id);
    const userB = await seedUser();
    const sessionB = await db.session.create({
      data: { tokenHash: hashToken(newToken()), userId: userB.id, expiresAt: new Date(Date.now() + 3_600_000) },
    });

    const res = await callRoute(
      sessionDELETE,
      buildRequest(`/api/auth/sessions/${sessionB.id}`, { method: "DELETE" }),
      { scopeHeaders: userHeaders(tokenA), params: { id: sessionB.id } },
    );
    expect(res.status).toBe(404);
    expect((await jsonOf(res)).code).toBe("NOT_FOUND");
    expect(await db.session.findUnique({ where: { id: sessionB.id } })).not.toBeNull();
  });

  it("an UNKNOWN id → the same 404 (indistinguishable from foreign)", async () => {
    const user = await seedUser();
    const token = await seedSessionFor(user.id);
    const res = await callRoute(
      sessionDELETE,
      buildRequest(`/api/auth/sessions/${uniq("missing")}`, { method: "DELETE" }),
      { scopeHeaders: userHeaders(token), params: { id: uniq("missing") } },
    );
    expect(res.status).toBe(404);
    expect((await jsonOf(res)).code).toBe("NOT_FOUND");
  });
});

describe("cookie-only auth — bearer fallback removed (ISSUE-013 / D30)", () => {
  it("a VALID session token in Authorization: Bearer with NO cookie → 401 (bearer no longer accepted)", async () => {
    const user = await seedUser();
    const token = await seedSessionFor(user.id); // a real, live, unexpired session row
    const res = await callRoute(
      sessionsGET,
      buildRequest("/api/auth/sessions"),
      // Bearer header ONLY — the jar stays empty. The pre-D30 server accepted
      // this; the cookie-only server must refuse it.
      { scopeHeaders: { authorization: `Bearer ${token}`, "sec-fetch-site": "same-origin" } },
    );
    expect(res.status).toBe(401);
    expect((await jsonOf(res)).code).toBe("UNAUTHORIZED");
    // The row itself is untouched — the request simply failed to authenticate.
    expect(await db.session.findUnique({ where: { tokenHash: hashToken(token) } })).not.toBeNull();
  });

  it("the SAME token delivered as the wasil_session cookie → 200", async () => {
    const user = await seedUser();
    const token = await seedSessionFor(user.id);
    const res = await callRoute(
      sessionsGET,
      buildRequest("/api/auth/sessions"),
      { scopeHeaders: userHeaders(token) },
    );
    expect(res.status).toBe(200);
    const body = await jsonOf<{ sessions: Array<{ current: boolean }> }>(res);
    expect(body.sessions).toHaveLength(1);
    expect(body.sessions[0].current).toBe(true);
  });
});
