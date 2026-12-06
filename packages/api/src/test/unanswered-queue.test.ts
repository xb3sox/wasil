/**
 * Issue #90: unanswered-questions queue. Questions the agent could not
 * answer are grouped by a normalised key; a manager can ignore one, and the
 * workspace Home shows how many are still open.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as z from "zod";

import { auth } from "@workspace/auth/server";
import { eq, inArray } from "@workspace/db";
import {
  agent,
  conversation,
  organization,
  unresolvedInquiry,
  user,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { appRouter } from "../index";
import {
  legacyInquiryKey,
  normalizeInquiryQuestion,
} from "../modules/agents/inquiry";
import { recordUnresolvedInquiry } from "../modules/chat/service";
import { getWorkspaceOverview } from "../modules/overview/service";

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const userIds: string[] = [];
const orgIds: string[] = [];

interface Actor {
  id: string;
  cookie: string;
}

const inquiriesSchema = z.object({
  inquiries: z.array(
    z.object({
      id: z.string(),
      sampleQuestion: z.string(),
      occurrenceCount: z.number(),
      status: z.string(),
      lastSeenAt: z.string(),
    }),
  ),
});

async function signIn(label: string): Promise<Actor> {
  const email = `unanswered-${label}-${RUN_ID}@example.com`;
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

function request(actor: Actor, path: string, method = "GET") {
  return appRouter.request(`${ORIGIN}${path}`, {
    method,
    headers: { cookie: actor.cookie, origin: ORIGIN },
  });
}

let owner: Actor;
let staff: Actor;
let outsider: Actor;
let orgId = "";
let agentId = "";
let conversationId = "";

describe("Issue #90: unanswered-questions queue", () => {
  beforeAll(async () => {
    [owner, staff, outsider] = await Promise.all([
      signIn("owner"),
      signIn("staff"),
      signIn("outsider"),
    ]);
    const org = await auth.api.createOrganization({
      body: {
        name: `unanswered-${RUN_ID}`,
        slug: `unanswered-${RUN_ID}`,
        userId: owner.id,
      },
    });
    if (!org) throw new Error("Failed to create test organization");
    orgId = org.id;
    orgIds.push(orgId);
    await auth.api.addMember({
      body: { userId: staff.id, organizationId: orgId, role: "member" },
    });
    const [created] = await db
      .insert(agent)
      .values({ workspaceId: orgId, name: "Bot", slug: `uq-${RUN_ID}` })
      .returning();
    agentId = created!.id;
    const [conv] = await db
      .insert(conversation)
      .values({
        workspaceId: orgId,
        agentId,
        visitorId: "v-uq",
        channel: "playground",
      })
      .returning();
    conversationId = conv!.id;
  }, 60_000);

  afterAll(async () => {
    if (orgIds.length) {
      await db.delete(organization).where(inArray(organization.id, orgIds));
    }
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
  });

  it("groups similar questions with a count and last-asked time", async () => {
    for (const question of [
      "What are your opening hours?",
      "what are your OPENING hours??",
      "ما هي ساعات العمل؟",
      "ما هيَ ساعـات العمل ؟",
      "Do you ship to Riyadh?",
    ]) {
      await recordUnresolvedInquiry({
        workspaceId: orgId,
        agentId,
        conversationId,
        question,
      });
    }

    const res = await request(
      staff,
      `/api/organizations/${orgId}/agents/${agentId}/inquiries?status=open`,
    );
    expect(res.status).toBe(200);
    const { inquiries } = inquiriesSchema.parse(await res.json());
    expect(inquiries).toHaveLength(3);
    expect(inquiries.map((i) => i.occurrenceCount)).toEqual([2, 2, 1]);
    for (const inquiry of inquiries) {
      expect(Number.isNaN(Date.parse(inquiry.lastSeenAt))).toBe(false);
    }
  });

  it("lets a manager ignore a question; members and outsiders cannot", async () => {
    const [row] = await db
      .select({ id: unresolvedInquiry.id })
      .from(unresolvedInquiry)
      .where(eq(unresolvedInquiry.sampleQuestion, "Do you ship to Riyadh?"));
    const path = `/api/organizations/${orgId}/agents/${agentId}/inquiries/${row!.id}/dismiss`;

    expect((await request(outsider, path, "POST")).status).toBe(403);
    expect((await request(staff, path, "POST")).status).toBe(403);

    const res = await request(owner, path, "POST");
    expect(res.status).toBe(200);
    const body = z
      .object({ inquiry: z.object({ id: z.string(), status: z.string() }) })
      .parse(await res.json());
    expect(body.inquiry).toEqual({ id: row!.id, status: "dismissed" });

    const missing = await request(
      owner,
      `/api/organizations/${orgId}/agents/${agentId}/inquiries/nope/dismiss`,
      "POST",
    );
    expect(missing.status).toBe(404);

    // Asked again after being ignored: it stays ignored.
    await recordUnresolvedInquiry({
      workspaceId: orgId,
      agentId,
      conversationId,
      question: "do you ship to riyadh",
    });

    const open = inquiriesSchema.parse(
      await (
        await request(
          owner,
          `/api/organizations/${orgId}/agents/${agentId}/inquiries?status=open`,
        )
      ).json(),
    );
    expect(open.inquiries.map((i) => i.id)).not.toContain(row!.id);
  });

  it("adopts a row stored under the pre-#90 key instead of duplicating it", async () => {
    const question = "Can I pay by card?";
    // Key written by the old normaliser (lowercase + collapsed spaces only).
    const legacyKey = legacyInquiryKey(question);
    expect(legacyKey).not.toBe(normalizeInquiryQuestion(question));
    const [legacy] = await db
      .insert(unresolvedInquiry)
      .values({
        workspaceId: orgId,
        agentId,
        normalizedQuestion: legacyKey,
        sampleQuestion: question,
        occurrenceCount: 4,
        lastConversationId: conversationId,
        status: "dismissed",
        lastSeenAt: new Date(),
      })
      .returning({ id: unresolvedInquiry.id });

    await recordUnresolvedInquiry({
      workspaceId: orgId,
      agentId,
      conversationId,
      question,
    });

    const rows = await db
      .select({
        id: unresolvedInquiry.id,
        normalizedQuestion: unresolvedInquiry.normalizedQuestion,
        occurrenceCount: unresolvedInquiry.occurrenceCount,
        status: unresolvedInquiry.status,
      })
      .from(unresolvedInquiry)
      .where(eq(unresolvedInquiry.sampleQuestion, question));
    expect(rows).toEqual([
      {
        id: legacy!.id,
        normalizedQuestion: normalizeInquiryQuestion(question),
        occurrenceCount: 5,
        status: "dismissed",
      },
    ]);
  });

  it("shows the open count on the Home overview", async () => {
    const overview = await getWorkspaceOverview(orgId, 7);
    expect(overview.attention.unanswered.count).toBe(2);
    expect(overview.attention.unanswered.items).toHaveLength(2);
    expect(overview.attention.unanswered.items[0]).toMatchObject({
      agentId,
      agentName: "Bot",
      occurrenceCount: 2,
    });
  });
});
