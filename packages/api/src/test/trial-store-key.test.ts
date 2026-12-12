/**
 * Issue #669: one free trial per store. A Salla/Zid store or WhatsApp number
 * that already redeemed a trial ends the running trial of any other
 * workspace that connects it, so a new email does not get a second trial
 * for the same store. The Salla and Zid OAuth connects are covered in
 * `salla-catalog-sync.test.ts` and `zid-integration.test.ts`.
 */
import { afterAll, describe, expect, it } from "vitest";

import { auth } from "@workspace/auth/server";
import { claimTrialIdentity } from "@workspace/billing/server";
import { eq, inArray } from "@workspace/db";
import {
  agent,
  organization,
  trialRedemption,
  user,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { appRouter } from "../index";

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const DAY_MS = 24 * 3600 * 1000;
const userIds: string[] = [];
const orgIds: string[] = [];

interface Actor {
  id: string;
  cookie: string;
}

/** A Meta-style numeric id no earlier run used. */
const freshId = () =>
  `${Date.now()}${Math.floor(Math.random() * 1_000_000)
    .toString()
    .padStart(6, "0")}`;

async function signIn(label: string): Promise<Actor> {
  const email = `trial-key-${label}-${RUN_ID}@example.com`;
  const signUp = await auth.api.signUpEmail({
    body: { email, password: PASSWORD, name: label },
  });
  userIds.push(signUp.user.id);
  await db
    .update(user)
    .set({ emailVerified: true })
    .where(eq(user.id, signUp.user.id));
  const res = await appRouter.request(`${ORIGIN}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  const cookie = res.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .filter((entry) => !entry?.includes("session_data"))
    .join("; ");
  return { id: signUp.user.id, cookie };
}

const call = (actor: Actor, method: string, path: string, body?: unknown) =>
  appRouter.request(`${ORIGIN}${path}`, {
    method,
    headers: {
      cookie: actor.cookie,
      origin: ORIGIN,
      "content-type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** A new email's workspace: Better Auth starts its 14-day trial. */
async function trialWorkspace(label: string) {
  const owner = await signIn(label);
  const res = await call(owner, "POST", "/api/auth/organization/create", {
    name: `Trial ${label}`,
    slug: `trial-key-${label}-${RUN_ID}`,
  });
  const { id } = (await res.json()) as { id: string };
  orgIds.push(id);
  const [row] = await db
    .insert(agent)
    .values({ workspaceId: id, name: `Agent ${label}`, slug: `a-${label}` })
    .returning({ id: agent.id });
  return { owner, orgId: id, agentId: row!.id };
}

/** A workspace with no trial (e.g. one from before trials existed). */
async function plainWorkspace(label: string) {
  const id = `trial-key-${label}-${RUN_ID}`;
  orgIds.push(id);
  await db
    .insert(organization)
    .values({ id, name: label, slug: id, createdAt: new Date() });
  return id;
}

const trialOf = async (workspaceId: string) =>
  (
    await db
      .select({ trialEndsAt: organization.trialEndsAt })
      .from(organization)
      .where(eq(organization.id, workspaceId))
  )[0]?.trialEndsAt ?? null;

const isTrialRunning = async (workspaceId: string) =>
  ((await trialOf(workspaceId))?.getTime() ?? 0) > Date.now();

const claim = (
  workspaceId: string,
  kind: "salla" | "zid" | "whatsapp",
  id: string,
) => db.transaction((tx) => claimTrialIdentity(tx, workspaceId, { kind, id }));

afterAll(async () => {
  if (orgIds.length) {
    await db
      .delete(trialRedemption)
      .where(inArray(trialRedemption.workspaceId, orgIds));
    await db.delete(organization).where(inArray(organization.id, orgIds));
  }
  if (userIds.length) {
    await db.delete(user).where(inArray(user.id, userIds));
  }
});

describe("claimTrialIdentity", () => {
  it("ends a new email's trial on a store another trial redeemed", async () => {
    const store = freshId();
    const first = await trialWorkspace("c1");
    const second = await trialWorkspace("c2");
    const firstTrial = await trialOf(first.orgId);
    expect(firstTrial!.getTime()).toBeGreaterThan(Date.now() + 13 * DAY_MS);

    expect(await claim(first.orgId, "salla", store)).toBe(false);
    // Reconnecting the store that redeemed it keeps the trial.
    expect(await claim(first.orgId, "salla", store)).toBe(false);
    expect(await trialOf(first.orgId)).toEqual(firstTrial);

    expect(await claim(second.orgId, "salla", store)).toBe(true);
    expect(await isTrialRunning(second.orgId)).toBe(false);
    expect(await isTrialRunning(first.orgId)).toBe(true);
  });

  it("still refuses the store after the redeeming workspace is deleted", async () => {
    const store = freshId();
    const first = await trialWorkspace("d1");
    expect(await claim(first.orgId, "zid", store)).toBe(false);
    await db.delete(organization).where(eq(organization.id, first.orgId));

    const next = await trialWorkspace("d2");
    expect(await claim(next.orgId, "zid", store)).toBe(true);
    expect(await isTrialRunning(next.orgId)).toBe(false);
  });

  it("keys each kind apart, and a workspace without a trial redeems nothing", async () => {
    const id = freshId();
    const noTrial = await plainWorkspace("n1");
    expect(await claim(noTrial, "salla", id)).toBe(false);
    expect(await trialOf(noTrial)).toBeNull();

    const ws = await trialWorkspace("k1");
    expect(await claim(ws.orgId, "salla", id)).toBe(false);
    const other = await trialWorkspace("k2");
    // The same id as a Zid store or a WhatsApp number is another store.
    expect(await claim(other.orgId, "zid", id)).toBe(false);
    expect(await claim(other.orgId, "whatsapp", id)).toBe(false);
    expect(await isTrialRunning(ws.orgId)).toBe(true);
    expect(await isTrialRunning(other.orgId)).toBe(true);
  });

  it("only records a store connected after the trial ended", async () => {
    const store = freshId();
    const ended = await trialWorkspace("e1");
    const endedAt = new Date(Date.now() - DAY_MS);
    await db
      .update(organization)
      .set({ trialEndsAt: endedAt })
      .where(eq(organization.id, ended.orgId));
    expect(await claim(ended.orgId, "salla", store)).toBe(false);
    expect(await trialOf(ended.orgId)).toEqual(endedAt);

    const next = await trialWorkspace("e2");
    expect(await claim(next.orgId, "salla", store)).toBe(true);
  });
});

const connections = (orgId: string) =>
  `/api/organizations/${orgId}/whatsapp/connections`;

describe("WhatsApp number trial", () => {
  it("ends a new email's trial on a number another trial redeemed", async () => {
    const phoneNumberId = freshId();
    const first = await trialWorkspace("w1");
    const created = await call(first.owner, "POST", connections(first.orgId), {
      agentId: first.agentId,
      phoneNumberId,
    });
    expect(created.status).toBe(201);
    expect(await isTrialRunning(first.orgId)).toBe(true);

    // The first workspace goes; the number comes back under a new email.
    await db.delete(organization).where(eq(organization.id, first.orgId));
    const second = await trialWorkspace("w2");
    expect(await isTrialRunning(second.orgId)).toBe(true);
    const again = await call(second.owner, "POST", connections(second.orgId), {
      agentId: second.agentId,
      phoneNumberId,
    });
    expect(again.status).toBe(201);
    expect(await isTrialRunning(second.orgId)).toBe(false);
  });

  it("keys a test number once it is made live", async () => {
    const phoneNumberId = freshId();
    const first = await trialWorkspace("s1");
    expect(
      (
        await call(first.owner, "POST", connections(first.orgId), {
          agentId: first.agentId,
          phoneNumberId,
        })
      ).status,
    ).toBe(201);
    await db.delete(organization).where(eq(organization.id, first.orgId));

    const second = await trialWorkspace("s2");
    const created = await call(
      second.owner,
      "POST",
      connections(second.orgId),
      { agentId: second.agentId, phoneNumberId, sandbox: true },
    );
    expect(created.status).toBe(201);
    // A test number is not a customer line: the trial keeps running.
    expect(await isTrialRunning(second.orgId)).toBe(true);

    const { connection } = (await created.json()) as {
      connection: { id: string };
    };
    const live = await call(
      second.owner,
      "PATCH",
      `${connections(second.orgId)}/${connection.id}`,
      { sandbox: false },
    );
    expect(live.status).toBe(200);
    expect(await isTrialRunning(second.orgId)).toBe(false);
  });
});
