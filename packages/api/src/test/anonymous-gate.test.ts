import { Hono } from "hono";
import { afterAll, describe, expect, it } from "vitest";

import { auth } from "@workspace/auth/server";
import { eq, inArray } from "@workspace/db";
import { organization, user } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpException } from "@workspace/shared/utils";

import { appRouter } from "../index";
import { enforceVerifiedUser } from "../middleware";

import type { User } from "@workspace/auth";

const appFor = (user: Partial<User>) =>
  new Hono<{ Variables: { user: User } }>()
    .use(async (c, next) => {
      c.set("user", user as User);
      await next();
    })
    .use(enforceVerifiedUser)
    .get("/", (c) => c.text("ok"))
    .onError((err, c) =>
      c.text("err", err instanceof HttpException ? 403 : 500),
    );

describe("anonymous / unverified gate", () => {
  it("does not expose anonymous sign-in by default", async () => {
    const res = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-in/anonymous", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
    );
    expect(res.status).toBe(404);
  });

  it("blocks anonymous users", async () => {
    const res = await appFor({
      isAnonymous: true,
      emailVerified: true,
    }).request("/");
    expect(res.status).toBe(403);
  });

  it("blocks unverified-email users", async () => {
    const res = await appFor({
      isAnonymous: false,
      emailVerified: false,
    }).request("/");
    expect(res.status).toBe(403);
  });

  it("allows verified users", async () => {
    const res = await appFor({
      isAnonymous: false,
      emailVerified: true,
    }).request("/");
    expect(res.status).toBe(200);
  });
});

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const userIds: string[] = [];

async function signIn(label: string, flags: { isAnonymous: boolean }) {
  const email = `anon-gate-${label}-${RUN_ID}@example.com`;
  const signUp = await auth.api.signUpEmail({
    body: { email, password: PASSWORD, name: label },
  });
  userIds.push(signUp.user.id);
  await db
    .update(user)
    .set({ emailVerified: true, isAnonymous: flags.isAnonymous })
    .where(eq(user.id, signUp.user.id));
  const res = await appRouter.request(`${ORIGIN}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  return res.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .join("; ");
}

const createOrg = (cookie: string, slug: string) =>
  appRouter.request(`${ORIGIN}/api/auth/organization/create`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: ORIGIN,
      cookie,
    },
    body: JSON.stringify({ name: slug, slug }),
  });

describe("anonymous gate (integration, plugin off)", () => {
  afterAll(async () => {
    await db
      .delete(organization)
      .where(inArray(organization.slug, [`ok-${RUN_ID}`, `ok2-${RUN_ID}`]));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
  });

  it("legacy anonymous account cannot create orgs or reach AI routes", async () => {
    const cookie = await signIn("legacy", { isAnonymous: true });
    expect((await createOrg(cookie, `bad-${RUN_ID}`)).status).toBe(403);
    for (const path of [
      "/api/ai/chat",
      "/api/organizations/x/agents",
      "/api/organizations/x/agents/y/sources/upload-url",
      "/api/organizations/x/agents/y/chat/stream",
    ]) {
      const res = await appRouter.request(`${ORIGIN}${path}`, {
        method: "POST",
        headers: {
          cookie,
          origin: ORIGIN,
          "content-type": "application/json",
        },
        body: "{}",
      });
      expect(`${path} ${res.status}`).toBe(`${path} 403`);
    }
  }, 30_000);

  it("legacy member keeps read access but cannot spend", async () => {
    const ownerCookie = await signIn("owner", { isAnonymous: false });
    const created = await createOrg(ownerCookie, `ok-${RUN_ID}`);
    const orgId = ((await created.json()) as { id: string }).id;
    const legacy = await signIn("member", { isAnonymous: true });
    const legacyId = userIds[userIds.length - 1] ?? "";
    await auth.api.addMember({
      body: { userId: legacyId, organizationId: orgId, role: "member" },
    });
    const headers = {
      cookie: legacy,
      origin: ORIGIN,
      "content-type": "application/json",
    };
    const read = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgId}/agents`,
      { headers },
    );
    expect(read.status).toBe(200);
    const write = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgId}/agents`,
      { method: "POST", headers, body: "{}" },
    );
    expect(write.status).toBe(403);
  }, 30_000);

  it("verified non-anonymous user can create an org", async () => {
    const cookie = await signIn("real", { isAnonymous: false });
    expect((await createOrg(cookie, `ok2-${RUN_ID}`)).status).toBe(200);
  }, 30_000);
});
