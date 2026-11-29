import { Hono } from "hono";
import { describe, expect, it } from "vitest";

import { auth } from "@workspace/auth/server";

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
    .onError((err, c) => c.text(err.message, 403));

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
