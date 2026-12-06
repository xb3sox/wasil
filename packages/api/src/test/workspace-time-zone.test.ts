/**
 * Issue #213: a workspace time zone (IANA, default Asia/Riyadh) used for
 * appointment notices and dashboard times when the appointment has no valid
 * stored zone, and by chat when the agent has no business-hours zone.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { auth } from "@workspace/auth/server";
import { and, eq, inArray } from "@workspace/db";
import {
  agent,
  appointmentRequest,
  auditEvent,
  conversation,
  member,
  message,
  organization,
  user,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { generateId } from "@workspace/shared/utils";

import { appRouter } from "../index";
import { resolveWorkspaceTimeZone } from "../modules/chat/service";

import type { AgentBusinessHours } from "@workspace/db/schema";

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const userIds: string[] = [];
const orgIds: string[] = [];

interface Actor {
  id: string;
  cookie: string;
}

async function signIn(label: string): Promise<Actor> {
  const email = `i213-${label}-${RUN_ID}@example.com`;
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

function call(actor: Actor, method: string, path: string, body?: unknown) {
  return Promise.resolve(
    appRouter.request(`${ORIGIN}${path}`, {
      method,
      headers: {
        cookie: actor.cookie,
        origin: ORIGIN,
        "content-type": "application/json",
      },
      body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
    }),
  );
}

async function json<T = Record<string, unknown>>(
  res: Response | Promise<Response>,
  status: number,
): Promise<T> {
  const r = await res;
  const text = await r.text();
  expect({ status: r.status, text }).toMatchObject({ status });
  return JSON.parse(text) as T;
}

let owner: Actor;
let plainMember: Actor;
let outsider: Actor;
let orgId: string;
let agentRow: typeof agent.$inferSelect;

const tzPath = () => `/api/organizations/${orgId}/time-zone`;

const hours = (timezone: string): AgentBusinessHours => ({
  enabled: false,
  timezone,
  schedule: [],
});

/** A widget appointment whose stored zone is `timezone`. */
async function seed(timezone: string, requestedAt: Date) {
  const [conv] = await db
    .insert(conversation)
    .values({
      workspaceId: orgId,
      agentId: agentRow.id,
      visitorId: `v-${crypto.randomUUID().slice(0, 8)}`,
      channel: "widget",
    })
    .returning();
  const [row] = await db
    .insert(appointmentRequest)
    .values({
      workspaceId: orgId,
      agentId: agentRow.id,
      conversationId: conv!.id,
      requestedAt,
      timezone,
    })
    .returning();
  return row!;
}

beforeAll(async () => {
  [owner, plainMember, outsider] = await Promise.all([
    signIn("owner"),
    signIn("member"),
    signIn("outsider"),
  ]);
  const res = await call(owner, "POST", "/api/auth/organization/create", {
    name: `i213-${RUN_ID}`,
    slug: `i213-${RUN_ID}`,
  });
  orgId = (await json<{ id: string }>(res, 200)).id;
  orgIds.push(orgId);
  await db.insert(member).values({
    id: generateId(),
    organizationId: orgId,
    userId: plainMember.id,
    role: "member",
    createdAt: new Date(),
  });
  [agentRow] = (await db
    .insert(agent)
    .values({
      workspaceId: orgId,
      name: "En",
      slug: `i213-en-${RUN_ID}`,
      branding: { language: "en" },
    })
    .returning()) as [typeof agent.$inferSelect];
}, 60_000);

afterAll(async () => {
  if (orgIds.length) {
    await db.delete(organization).where(inArray(organization.id, orgIds));
  }
  if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
});

describe("Issue #213: workspace time zone setting", () => {
  it("defaults to Asia/Riyadh", async () => {
    const res = await json<{ timeZone: string }>(
      call(plainMember, "GET", tzPath()),
      200,
    );
    expect(res.timeZone).toBe("Asia/Riyadh");
  });

  it("rejects invalid zones, non-admins and outsiders", async () => {
    await json(call(owner, "PUT", tzPath(), { timeZone: "Mars/Olympus" }), 422);
    await json(call(owner, "PUT", tzPath(), { timeZone: "" }), 422);
    await json(
      call(plainMember, "PUT", tzPath(), { timeZone: "Asia/Dubai" }),
      403,
    );
    await json(
      call(outsider, "PUT", tzPath(), { timeZone: "Asia/Dubai" }),
      403,
    );
    await json(call(outsider, "GET", tzPath()), 403);
    const [row] = await db
      .select({ timeZone: organization.timeZone })
      .from(organization)
      .where(eq(organization.id, orgId));
    expect(row?.timeZone).toBe("Asia/Riyadh");
  });

  it("an admin sets it; the change is audited", async () => {
    const res = await json<{ timeZone: string }>(
      call(owner, "PUT", tzPath(), { timeZone: "UTC" }),
      200,
    );
    expect(res.timeZone).toBe("UTC");
    const read = await json<{ timeZone: string }>(
      call(plainMember, "GET", tzPath()),
      200,
    );
    expect(read.timeZone).toBe("UTC");
    const events = await db
      .select({ diff: auditEvent.diff })
      .from(auditEvent)
      .where(
        and(
          eq(auditEvent.workspaceId, orgId),
          eq(auditEvent.action, "workspace.time_zone_updated"),
        ),
      );
    expect(events.map((e) => e.diff)).toContainEqual({
      from: "Asia/Riyadh",
      to: "UTC",
    });
  });
});

describe("Issue #213: appointment times fall back to the workspace zone", () => {
  // 22:30 UTC on 2 June is 3 June in Riyadh, still 2 June in UTC.
  const at = new Date("2032-06-02T22:30:00Z");

  it("dashboard: an appointment without a valid stored zone shows the workspace zone", async () => {
    await json(
      call(owner, "PUT", tzPath(), { timeZone: "Europe/London" }),
      200,
    );
    const blank = await seed("", at);
    const invalid = await seed("Not/AZone", at);
    const stored = await seed("Asia/Dubai", at);

    const list = await json<{
      appointments: { id: string; timezone: string }[];
    }>(call(owner, "GET", `/api/organizations/${orgId}/appointments`), 200);
    const zoneOf = (id: string) =>
      list.appointments.find((a) => a.id === id)?.timezone;
    expect(zoneOf(blank.id)).toBe("Europe/London");
    expect(zoneOf(invalid.id)).toBe("Europe/London");
    expect(zoneOf(stored.id)).toBe("Asia/Dubai");

    const one = await json<{ appointment: { timezone: string } }>(
      call(
        owner,
        "GET",
        `/api/organizations/${orgId}/appointments/${blank.id}`,
      ),
      200,
    );
    expect(one.appointment.timezone).toBe("Europe/London");
  });

  it("customer notice: rendered in the workspace zone when the appointment has none", async () => {
    await json(call(owner, "PUT", tzPath(), { timeZone: "UTC" }), 200);
    const a = await seed("", at);
    await json(
      call(
        owner,
        "POST",
        `/api/organizations/${orgId}/appointments/${a.id}/confirm`,
        { time: at.toISOString() },
      ),
      200,
    );
    const [notice] = await db
      .select({ content: message.content })
      .from(message)
      .where(
        and(
          eq(message.conversationId, a.conversationId),
          eq(message.senderType, "human"),
        ),
      );
    // UTC still sees Wednesday 2 June at 10:30 PM (Riyadh would be 3 June).
    expect(notice?.content).toContain("Wednesday");
    expect(notice?.content).toMatch(/10:30/);
  });

  it("chat: the agent zone wins, else the workspace zone, else Asia/Riyadh", () => {
    expect(resolveWorkspaceTimeZone(hours("Asia/Dubai"), "UTC")).toBe(
      "Asia/Dubai",
    );
    expect(resolveWorkspaceTimeZone(hours(""), "Europe/London")).toBe(
      "Europe/London",
    );
    expect(resolveWorkspaceTimeZone(null, "Europe/London")).toBe(
      "Europe/London",
    );
    expect(resolveWorkspaceTimeZone(null, null)).toBe("Asia/Riyadh");
  });
});
