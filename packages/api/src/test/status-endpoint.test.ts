import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { auth } from "@workspace/auth/server";
import { eq, inArray } from "@workspace/db";
import { user } from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { appRouter } from "../index";

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const createdUserIds: string[] = [];

const signIn = async (email: string, role?: string) => {
  const signUp = await auth.api.signUpEmail({
    body: { email, password: PASSWORD, name: "Status" },
  });
  createdUserIds.push(signUp.user.id);
  await db
    .update(user)
    .set({ emailVerified: true, ...(role ? { role } : {}) })
    .where(eq(user.id, signUp.user.id));
  const res = await appRouter.request(`${ORIGIN}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  return res.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
};

const getStatus = (cookie?: string, method = "GET") =>
  appRouter.request(`${ORIGIN}/api/status`, {
    method,
    headers: cookie ? { cookie } : {},
  });

// Vitest runs with NODE_ENV=test: the status endpoint is gated as in
// production (only local development leaves it open).
describe("/api/status and /api/health", () => {
  let memberCookie = "";
  let adminCookie = "";

  beforeAll(async () => {
    memberCookie = await signIn(`status-member-${RUN_ID}@example.com`);
    adminCookie = await signIn(`status-admin-${RUN_ID}@example.com`, "admin");
  });

  afterAll(async () => {
    await db.delete(user).where(inArray(user.id, createdUserIds));
  });

  it("refuses anonymous callers", async () => {
    expect((await getStatus()).status).toBe(401);
    expect((await getStatus(undefined, "HEAD")).status).toBe(401);
  });

  it("refuses signed-in users who are not global admins", async () => {
    expect((await getStatus(memberCookie)).status).toBe(403);
  });

  it("gives admins JSON metrics, never the CDN-loading HTML dashboard", async () => {
    const res = await getStatus(adminCookie);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toHaveProperty("snapshot");
    expect(JSON.stringify(body)).not.toContain("<script");
  });

  it("no longer serves the dashboard's metrics sub-route", async () => {
    const res = await appRouter.request(`${ORIGIN}/api/status/api/metrics`, {
      headers: { cookie: adminCookie },
    });
    expect(res.status).toBe(404);
  });

  it("keeps a public liveness probe", async () => {
    const res = await appRouter.request(`${ORIGIN}/api/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });
});
