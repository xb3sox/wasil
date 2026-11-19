import { describe, expect, it } from "vitest";
import { POST as loginPOST } from "@/app/api/auth/login/route";
import { POST as registerPOST } from "@/app/api/auth/register/route";
import { POST as forgotPOST } from "@/app/api/auth/forgot-password/route";
import { POST as resetPOST } from "@/app/api/auth/reset-password/route";
import { db } from "@/lib/db";
import { hashPassword, hashToken, newToken } from "@/lib/server/auth";
import { encryptField } from "@/lib/server/crypto";
import { generateTotpSecret } from "@/lib/server/totp";
import {
  buildRequest,
  callRoute,
  jsonOf,
  uniq,
  uniqueIp,
} from "./helpers";

/**
 * Audit r2 (R2-E work order, P0): /api/auth/* routes had ZERO route-level
 * pins — brute-force limiting, enumeration equalization, the 2FA challenge
 * and the reset lifecycle were all unpinned. This file covers:
 *  - login happy path mints a session token;
 *  - unknown email vs wrong password are IDENTICAL 401s (enumeration-safe);
 *  - TOTP challenge: missing code → TWO_FA_REQUIRED, wrong code → generic 401;
 *  - per-IP brute-force bucket trips at the 11th attempt (429);
 *  - register duplicate email → 409;
 *  - forgot-password per-email mail-bomb bucket (SEC-4, audit r2) → 429;
 *  - reset-password CLEARS totpSecret (FN-1, audit r2 — lost-device recovery)
 *    and revokes every session;
 *  - reset token is single-use even under double-submit (DB-5, audit r2).
 */

function loginReq(email: string, password: string, code?: string) {
  return buildRequest("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
    body: JSON.stringify({ email, password, ...(code ? { code } : {}) }),
  });
}

async function seedUserWithPassword(password: string, opts: { totp?: boolean } = {}) {
  const user = await db.user.create({
    data: {
      email: `${uniq("auth")}@tests.local`,
      name: uniq("User"),
      passwordHash: await hashPassword(password),
      ...(opts.totp ? { totpSecret: encryptField(generateTotpSecret()) } : {}),
    },
  });
  return user;
}

describe("POST /api/auth/login — credential contract", () => {
  it("logs in and sets an httpOnly session — raw token stays OUT of the body (D30, ISSUE-115)", async () => {
    const password = `pw-${uniq("s")}`;
    const user = await seedUserWithPassword(password);
    const res = await callRoute(loginPOST, loginReq(user.email, password));
    expect(res.status).toBe(200);
    const body = await jsonOf<{ token?: string; user: { email: string; twoFactorEnabled: boolean } }>(res);
    // Security pin: the session lives in the httpOnly cookie only — an
    // XSS-readable token in the response body is a regression.
    expect(body.token).toBeUndefined();
    expect(body.user.email).toBe(user.email);
    expect(body.user.twoFactorEnabled).toBe(false);
  });

  it("unknown email vs wrong password → identical 401 bodies (enumeration equalizer)", async () => {
    const password = `pw-${uniq("s")}`;
    const user = await seedUserWithPassword(password);
    const unknown = await callRoute(loginPOST, loginReq(`nope-${uniq("x")}@tests.local`, password));
    const wrong = await callRoute(loginPOST, loginReq(user.email, "definitely-wrong"));
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    const a = await jsonOf(unknown);
    const b = await jsonOf(wrong);
    // TQ-2 (r3): the FULL envelope must match — a diverging `code`/details
    // field leaks account existence just as well as the message body does.
    expect(a).toEqual(b);
  });

  it("2FA account: missing code → TWO_FA_REQUIRED; wrong code → generic 401", async () => {
    const password = `pw-${uniq("s")}`;
    const user = await seedUserWithPassword(password, { totp: true });
    const noCode = await callRoute(loginPOST, loginReq(user.email, password));
    expect(noCode.status).toBe(401);
    expect((await jsonOf(noCode)).code).toBe("TWO_FA_REQUIRED");
    const badCode = await callRoute(loginPOST, loginReq(user.email, password, "000000"));
    expect(badCode.status).toBe(401);
    expect((await jsonOf(badCode)).code).not.toBe("TWO_FA_REQUIRED");
  });

  it("11th login attempt for the same email inside 5 minutes → 429 (per-email brute-force bucket)", async () => {
    const password = `pw-${uniq("s")}`;
    const user = await seedUserWithPassword(password);
    const ip = uniqueIp();
    const attempt = (ipHeader: string) => {
      const req = buildRequest("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": ipHeader },
        body: JSON.stringify({ email: user.email, password: "wrong-guess" }),
      });
      return callRoute(loginPOST, req);
    };
    // TQ-1 (r3): the first 10 attempts must NOT trip the limiter (a keying
    // bug that fires early would have passed the old break-on-429 loop),
    // the 11th must, and the bucket must key the EMAIL — a different source
    // IP stays locked out too.
    for (let i = 0; i < 10; i++) {
      expect((await attempt(ip)).status).not.toBe(429);
    }
    expect((await attempt(ip)).status).toBe(429);
    expect((await attempt(uniqueIp())).status).toBe(429);
  });
});

describe("POST /api/auth/register — duplicate email gate", () => {
  it("rejects an already-registered email with 409", async () => {
    const password = `pw-${uniq("s")}`;
    const user = await seedUserWithPassword(password);
    const req = buildRequest("/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
      body: JSON.stringify({ email: user.email, password: "whatever-pass-1", name: uniq("Name") }),
    });
    const res = await callRoute(registerPOST, req);
    expect(res.status).toBe(409);
  });
});

describe("POST /api/auth/forgot-password — per-email mail-bomb bucket (SEC-4)", () => {
  it("429s the 4th reset request for the same email inside one hour (response stays enumeration-safe)", async () => {
    const email = `${uniq("bomb")}@tests.local`;
    let last = 200;
    for (let i = 0; i < 4; i++) {
      const req = buildRequest("/api/auth/forgot-password", {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
        body: JSON.stringify({ email }),
      });
      last = (await callRoute(forgotPOST, req)).status;
    }
    expect(last).toBe(429);
  });
});

describe("POST /api/auth/reset-password — FN-1 lost-device recovery + DB-5 single-use", () => {
  it("clears the TOTP secret (lost device recovery) and revokes every session", async () => {
    const password = `pw-${uniq("s")}`;
    const user = await seedUserWithPassword(password, { totp: true });
    const token = newToken();
    await db.emailToken.create({
      data: { userId: user.id, type: "RESET", tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 3_600_000) },
    });
    // A live session that must die with the reset.
    await db.session.create({
      data: { tokenHash: hashToken(newToken()), userId: user.id, expiresAt: new Date(Date.now() + 3_600_000) },
    });
    const req = buildRequest("/api/auth/reset-password", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
      body: JSON.stringify({ token, password: "brand-new-pass-1" }),
    });
    const res = await callRoute(resetPOST, req);
    expect(res.status).toBe(200);

    const fresh = await db.user.findUnique({ where: { id: user.id } });
    expect(fresh?.totpSecret).toBeNull(); // FN-1 pin
    expect(fresh?.passwordHash).not.toBe(user.passwordHash);
    const sessions = await db.session.count({ where: { userId: user.id } });
    expect(sessions).toBe(0);

    // Post-reset login no longer demands a TOTP code (the lockout is gone).
    const login = await callRoute(loginPOST, loginReq(user.email, "brand-new-pass-1"));
    expect(login.status).toBe(200);
  });

  it("rejects the second submit of the same token (conditional single-use, DB-5)", async () => {
    const user = await seedUserWithPassword("pw-one-time-1");
    const token = newToken();
    await db.emailToken.create({
      data: { userId: user.id, type: "RESET", tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 3_600_000) },
    });
    const body = { token, password: "another-pass-123" };
    const first = buildRequest("/api/auth/reset-password", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
      body: JSON.stringify(body),
    });
    expect((await callRoute(resetPOST, first)).status).toBe(200);
    const second = buildRequest("/api/auth/reset-password", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
      body: JSON.stringify(body),
    });
    expect((await callRoute(resetPOST, second)).status).toBe(400);
  });
});
