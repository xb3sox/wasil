/**
 * Issue #512: the weekly email report. Real database; the mail provider is
 * a recording fake. Owners and admins get last week's numbers for their own
 * workspace only, in their chosen language, once a week, unless they
 * turned it off; a failed send is retried by a later pass.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { and, eq, inArray } from "@workspace/db";
import {
  agent,
  conversation,
  conversationAnalysis,
  member,
  organization,
  user,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { config as i18nConfig } from "@workspace/i18n";

import {
  formatReportPeriod,
  reportWeek,
  sendDueWeeklyReports,
} from "../modules/assistant/weekly-report";

import type { WeeklyReportEmail } from "../modules/assistant/weekly-report";

const RUN_ID = crypto.randomUUID().slice(0, 8);
const DAY = 24 * 60 * 60 * 1000;
const APP = "https://app.wasil.example";
/** Sunday 6 December 2026, 09:00 UTC: last week is 29 Nov to 5 Dec. */
const NOW = new Date("2026-12-06T09:00:00.000Z");
const LAST_WEEK = new Date("2026-12-02T10:00:00.000Z");
const WEEK_BEFORE = new Date("2026-11-25T10:00:00.000Z");

const orgIds: string[] = [];
const userIds: string[] = [];

async function createUser(label: string) {
  const id = `wr-${label}-${RUN_ID}`;
  await db.insert(user).values({
    id,
    name: label,
    email: `${id}@example.com`,
    emailVerified: true,
  });
  userIds.push(id);
  return id;
}

async function createWorkspace(label: string) {
  const id = `wr-org-${label}-${RUN_ID}`;
  await db.insert(organization).values({
    id,
    name: `Workspace ${label}`,
    slug: id,
    createdAt: new Date(),
  });
  orgIds.push(id);
  return id;
}

async function addMember(
  workspaceId: string,
  userId: string,
  role: string,
  settings: { weeklyReportEnabled?: boolean; weeklyReportLocale?: string } = {},
) {
  await db.insert(member).values({
    id: `${workspaceId}-${userId}`,
    organizationId: workspaceId,
    userId,
    role,
    createdAt: new Date(),
    ...settings,
  });
}

function recorder(fail: (email: WeeklyReportEmail) => boolean = () => false) {
  const sent: WeeklyReportEmail[] = [];
  return {
    sent,
    deps: {
      appUrl: APP,
      isConfigured: () => true,
      send: async (email: WeeklyReportEmail) => {
        if (fail(email)) throw new Error("SMTP down");
        sent.push(email);
      },
    },
  };
}

let orgA: string;
let orgB: string;
let owner: string;
let admin: string;
let optedOut: string;
let staff: string;
let ownerB: string;

const convo = (
  workspaceId: string,
  agentId: string,
  createdAt: Date,
  status: "active" | "closed" = "active",
  channel: "widget" | "playground" = "widget",
) => ({
  workspaceId,
  agentId,
  visitorId: `v-${crypto.randomUUID()}`,
  channel,
  status,
  createdAt,
  lastMessageAt: createdAt,
});

describe("Issue #512: weekly email report", () => {
  beforeAll(async () => {
    [orgA, orgB] = await Promise.all([
      createWorkspace("a"),
      createWorkspace("b"),
    ]);
    [owner, admin, optedOut, staff, ownerB] = await Promise.all([
      createUser("owner"),
      createUser("admin"),
      createUser("optout"),
      createUser("staff"),
      createUser("owner-b"),
    ]);
    await addMember(orgA, owner, "owner");
    await addMember(orgA, admin, "admin", { weeklyReportLocale: "en" });
    await addMember(orgA, optedOut, "admin", { weeklyReportEnabled: false });
    await addMember(orgA, staff, "member");
    await addMember(orgB, ownerB, "owner", { weeklyReportLocale: "en" });

    const [agentA] = await db
      .insert(agent)
      .values({ workspaceId: orgA, name: "A", slug: `wr-a-${RUN_ID}` })
      .returning();
    const [agentB] = await db
      .insert(agent)
      .values({ workspaceId: orgB, name: "B", slug: `wr-b-${RUN_ID}` })
      .returning();
    const rows = await db
      .insert(conversation)
      .values([
        // Org A last week: 4 real conversations, 3 resolved.
        convo(orgA, agentA!.id, LAST_WEEK, "closed"),
        convo(orgA, agentA!.id, LAST_WEEK, "closed"),
        convo(orgA, agentA!.id, LAST_WEEK, "closed"),
        convo(orgA, agentA!.id, LAST_WEEK),
        // Tests and other weeks do not count.
        convo(orgA, agentA!.id, LAST_WEEK, "closed", "playground"),
        convo(orgA, agentA!.id, WEEK_BEFORE),
        convo(orgA, agentA!.id, new Date(NOW.getTime() - 60_000)),
        // Org B: its own numbers only.
        convo(orgB, agentB!.id, LAST_WEEK),
      ])
      .returning({
        id: conversation.id,
        workspaceId: conversation.workspaceId,
      });
    await db.insert(conversationAnalysis).values([
      ...rows.slice(0, 3).map((row) => ({
        conversationId: row.id,
        workspaceId: orgA,
        topic: "shipping",
        sentiment: "neutral" as const,
        analyzedAt: LAST_WEEK,
      })),
      {
        conversationId: rows[3]!.id,
        workspaceId: orgA,
        topic: "returns",
        sentiment: "negative" as const,
        analyzedAt: LAST_WEEK,
      },
      {
        conversationId: rows[7]!.id,
        workspaceId: orgB,
        topic: "secret-b",
        sentiment: "neutral" as const,
        analyzedAt: LAST_WEEK,
      },
    ]);
  }, 60_000);

  afterAll(async () => {
    if (orgIds.length) {
      await db.delete(organization).where(inArray(organization.id, orgIds));
    }
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
  });

  it("reports the last whole UTC week from Sunday morning, for three days", () => {
    const week = reportWeek(NOW);
    expect(week.from.toISOString()).toBe("2026-11-29T00:00:00.000Z");
    expect(week.until.toISOString()).toBe("2026-12-06T00:00:00.000Z");
    expect(week.due).toBe(true);
    expect(reportWeek(new Date("2026-12-06T04:59:00.000Z")).due).toBe(false);
    expect(reportWeek(new Date("2026-12-08T23:59:00.000Z")).due).toBe(true);
    expect(reportWeek(new Date("2026-12-09T00:00:00.000Z")).due).toBe(false);
    expect(formatReportPeriod(week.from, week.until, "en")).toBe(
      "29 November - 5 December 2026",
    );
    expect(formatReportPeriod(week.from, week.until, "ar")).toMatch(
      /^29 نوفمبر - 5 ديسمبر 2026$/u,
    );
  });

  it("emails each owner and admin of the workspace its own numbers, in their language", async () => {
    const { sent, deps } = recorder();
    const result = await sendDueWeeklyReports(
      { now: NOW, workspaceId: orgA },
      deps,
    );
    expect(result).toEqual({ claimed: 2, sent: 2, failed: 0 });

    const byTo = new Map(sent.map((email) => [email.to, email]));
    expect([...byTo.keys()].sort()).toEqual(
      [`${owner}@example.com`, `${admin}@example.com`].sort(),
    );
    expect(byTo.get(`${admin}@example.com`)).toEqual({
      to: `${admin}@example.com`,
      locale: "en",
      variables: {
        url: `${APP}/dashboard/${orgA}/analytics?period=7`,
        settingsUrl: `${APP}/dashboard/${orgA}/settings`,
        workspace: "Workspace a",
        period: "29 November - 5 December 2026",
        conversations: "4",
        previousConversations: "1",
        resolutionRate: "75%",
        handedOff: "0",
        unanswered: "0",
        topics: ["shipping (3)", "returns (1)"],
      },
    });
    // No language chosen: the default locale.
    expect(byTo.get(`${owner}@example.com`)?.locale).toBe(
      i18nConfig.defaultLocale,
    );
    expect(JSON.stringify(sent)).not.toContain("secret-b");
  });

  it("sends a week once, and nothing outside its window", async () => {
    const again = recorder();
    expect(
      await sendDueWeeklyReports({ now: NOW, workspaceId: orgA }, again.deps),
    ).toEqual({ claimed: 0, sent: 0, failed: 0 });

    const early = recorder();
    await sendDueWeeklyReports(
      { now: new Date("2026-12-13T04:00:00.000Z"), workspaceId: orgB },
      early.deps,
    );
    const late = recorder();
    await sendDueWeeklyReports(
      { now: new Date("2026-12-09T01:00:00.000Z"), workspaceId: orgB },
      late.deps,
    );
    expect([...early.sent, ...late.sent]).toEqual([]);

    const offline = recorder();
    expect(
      await sendDueWeeklyReports(
        { now: NOW, workspaceId: orgB },
        { ...offline.deps, isConfigured: () => false },
      ),
    ).toEqual({ claimed: 0, sent: 0, failed: 0 });
  });

  it("retries a failed send on a later pass", async () => {
    const failing = recorder(() => true);
    expect(
      await sendDueWeeklyReports({ now: NOW, workspaceId: orgB }, failing.deps),
    ).toEqual({ claimed: 1, sent: 0, failed: 1 });
    const [row] = await db
      .select({ week: member.weeklyReportWeek })
      .from(member)
      .where(and(eq(member.organizationId, orgB), eq(member.userId, ownerB)));
    expect(row?.week).toBeNull();

    const retry = recorder();
    expect(
      await sendDueWeeklyReports({ now: NOW, workspaceId: orgB }, retry.deps),
    ).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(retry.sent[0]?.variables).toMatchObject({
      workspace: "Workspace b",
      conversations: "1",
      resolutionRate: "0%",
      topics: ["secret-b (1)"],
    });
  });

  it("starts again the next week", async () => {
    const next = recorder();
    const result = await sendDueWeeklyReports(
      { now: new Date(NOW.getTime() + 7 * DAY), workspaceId: orgA },
      next.deps,
    );
    expect(result.sent).toBe(2);
    expect(next.sent[0]?.variables.period).toBe("6 - 12 December 2026");
  });
});
