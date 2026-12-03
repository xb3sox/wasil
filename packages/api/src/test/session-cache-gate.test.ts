import { Hono } from "hono";
import { afterAll, describe, expect, it } from "vitest";

import { auth } from "@workspace/auth/server";
import { eq } from "@workspace/db";
import { user } from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { appRouter } from "../index";
import { enforceAuth, enforceVerifiedUser } from "../middleware";
import { onError } from "../utils/on-error";

import type { User } from "@workspace/auth";

/**
 * #270: Better Auth's session cookie cache keeps a session snapshot for up to
 * 5 minutes. A user who loses email verification after a session started
 * must not keep passing the verified-email gate on the cached cookie — the
 * gate re-reads the user from the database.
 */

const ORIGIN = "http://localhost:3000";
const PASSWORD = "Pa$$w0rd-strong";

const gatedApp = () =>
  new Hono<{ Variables: { user: User } }>()
    .use(enforceAuth, enforceVerifiedUser)
    .get("/gated", (c) => c.json({ id: c.var.user.id }))
    .onError((e) => onError(e));

/** A cookie jar: captures set-cookie from each response and replays them. */
class CookieJar {
  private cookies = new Map<string, string>();

  absorb(res: Response) {
    for (const cookie of res.headers.getSetCookie()) {
      const pair = cookie.split(";")[0];
      if (!pair) continue;
      const eq = pair.indexOf("=");
      if (eq > 0) this.cookies.set(pair.slice(0, eq), pair.slice(eq + 1));
    }
  }

  get header(): string {
    return [...this.cookies.entries()]
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }
}

const RUN_ID = Date.now().toString(36);
let userId = "";

async function signInVerified() {
  const email = `stale-gate-${RUN_ID}@example.com`;
  const signUp = await auth.api.signUpEmail({
    body: { email, password: PASSWORD, name: "Stale Gate" },
  });
  userId = signUp.user.id;
  await db.update(user).set({ emailVerified: true }).where(eq(user.id, userId));

  const jar = new CookieJar();
  const signIn = await appRouter.request(`${ORIGIN}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  expect(signIn.status).toBe(200);
  jar.absorb(signIn);
  return jar;
}

describe("verified-email gate vs the cached session cookie (#270)", () => {
  it("rejects a user whose verification was revoked after the cookie cached", async () => {
    const jar = await signInVerified();
    const app = gatedApp();

    // Prime the session cookie cache: an ordinary gated read stores the
    // cached snapshot (verified: true).
    const prime = await app.request("/gated", {
      headers: { cookie: jar.header },
    });
    expect(prime.status).toBe(200);
    jar.absorb(prime);

    // The verification is revoked directly in the database.
    await db
      .update(user)
      .set({ emailVerified: false })
      .where(eq(user.id, userId));

    // The same cookies — cached snapshot still says verified — must NOT
    // pass the gate (#270).
    const res = await app.request("/gated", {
      headers: { cookie: jar.header },
    });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe(
      "error.forbidden",
    );

    // Sanity: verification restored, the same session passes again.
    await db
      .update(user)
      .set({ emailVerified: true })
      .where(eq(user.id, userId));
    const restored = await app.request("/gated", {
      headers: { cookie: jar.header },
    });
    expect(restored.status).toBe(200);
  });
});

afterAll(async () => {
  if (!userId) return;
  // Same cleanup pattern as the other auth tests: rows cascade on delete.
  await db.delete(user).where(eq(user.id, userId));
});
