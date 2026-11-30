/**
 * Issue #56: the visitor rates a resolved conversation (thumbs), stored on the
 * conversation itself, readable back through the visitor's messages read.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as z from "zod";

import { auth } from "@workspace/auth/server";
import { eq, inArray } from "@workspace/db";
import {
  agent,
  allowedDomain,
  conversation,
  organization,
  user,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { appRouter } from "../index";
import { issueVisitorToken } from "../modules/widget/visitor-token";

const ORIGIN = "http://localhost:3000";
const SITE = "https://shop.csat-example.com";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);

const createdOrgIds: string[] = [];
const createdUserIds: string[] = [];

const readSchema = z.object({
  status: z.string(),
  csat: z.enum(["up", "down"]).nullable(),
});

describe("widget CSAT on a resolved conversation", () => {
  let workspaceId = "";
  let agentId = "";
  let otherAgentId = "";
  let conversationId = "";
  const visitorId = `vis_csat${RUN_ID}`;

  const token = () =>
    issueVisitorToken({ workspaceId, agentId, conversationId }, visitorId);

  const rate = (rating: unknown, opts?: { agent?: string; token?: string }) =>
    appRouter.request(
      `${ORIGIN}/api/widget/${opts?.agent ?? agentId}/conversations/${conversationId}/csat`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: SITE,
          "x-visitor-token": opts?.token ?? token(),
        },
        body: JSON.stringify({ rating }),
      },
    );

  const read = async () => {
    const res = await appRouter.request(
      `${ORIGIN}/api/widget/${agentId}/conversations/${conversationId}/messages`,
      { headers: { origin: SITE, "x-visitor-token": token() } },
    );
    expect(res.status).toBe(200);
    return readSchema.parse(await res.json());
  };

  const setStatus = (status: "active" | "closed" | "human_handling") =>
    db
      .update(conversation)
      .set({ status })
      .where(eq(conversation.id, conversationId));

  beforeAll(async () => {
    const email = `csat-${RUN_ID}@example.com`;
    const signUp = await auth.api.signUpEmail({
      body: { email, password: PASSWORD, name: "CSAT Owner" },
    });
    createdUserIds.push(signUp.user.id);
    await db
      .update(user)
      .set({ emailVerified: true })
      .where(eq(user.id, signUp.user.id));
    const signIn = await appRouter.request(`${ORIGIN}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ email, password: PASSWORD }),
    });
    const cookie = signIn.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const org = await auth.api.createOrganization({
      body: {
        name: `CSAT Org ${RUN_ID}`,
        slug: `csat-${RUN_ID}`,
        userId: signUp.user.id,
      },
    });
    if (!org) throw new Error("Failed to create test organization");
    workspaceId = org.id;
    createdOrgIds.push(org.id);

    const createAgent = async (slug: string) => {
      const res = await appRouter.request(
        `${ORIGIN}/api/organizations/${workspaceId}/agents`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: ORIGIN,
            cookie,
          },
          body: JSON.stringify({
            name: "CSAT Bot",
            slug,
            systemPrompt: "Answer from verified sources only.",
          }),
        },
      );
      if (res.status !== 201) throw new Error(`agent create ${res.status}`);
      const id = z
        .object({ agent: z.object({ id: z.string() }) })
        .parse(await res.json()).agent.id;
      await db.update(agent).set({ status: "active" }).where(eq(agent.id, id));
      await db
        .insert(allowedDomain)
        .values({ agentId: id, domain: new URL(SITE).host });
      return id;
    };
    agentId = await createAgent(`csat-bot-${RUN_ID}`);
    otherAgentId = await createAgent(`csat-other-${RUN_ID}`);

    const [conv] = await db
      .insert(conversation)
      .values({ workspaceId, agentId, visitorId, channel: "widget" })
      .returning({ id: conversation.id });
    if (!conv) throw new Error("conversation insert failed");
    conversationId = conv.id;
  }, 30_000);

  afterAll(async () => {
    if (createdOrgIds.length > 0) {
      await db
        .delete(organization)
        .where(inArray(organization.id, createdOrgIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(user).where(inArray(user.id, createdUserIds));
    }
  }, 30_000);

  it("refuses to rate a conversation that is not resolved", async () => {
    for (const status of ["active", "human_handling"] as const) {
      await setStatus(status);
      const res = await rate("up");
      expect(res.status).toBe(409);
      expect(z.object({ code: z.string() }).parse(await res.json()).code).toBe(
        "chat.conversation_not_resolved",
      );
    }
    expect((await read()).csat).toBe(null);
  });

  it("stores the rating on the resolved conversation; the latest wins", async () => {
    await setStatus("closed");
    expect(await read()).toEqual(
      expect.objectContaining({ status: "closed", csat: null }),
    );

    const up = await rate("up");
    expect(up.status).toBe(200);
    expect(await up.json()).toEqual({ csat: "up" });
    expect((await read()).csat).toBe("up");

    expect((await rate("down")).status).toBe(200);
    const [row] = await db
      .select({ rating: conversation.csatRating, at: conversation.csatAt })
      .from(conversation)
      .where(eq(conversation.id, conversationId));
    expect(row?.rating).toBe("down");
    expect(row?.at).toBeInstanceOf(Date);
  });

  it("rejects a bad rating, a bad token and another agent's route", async () => {
    await db
      .update(conversation)
      .set({ status: "closed", csatRating: "down" })
      .where(eq(conversation.id, conversationId));
    expect((await rate("5")).status).toBe(422);
    expect((await rate("up", { token: "v1.0.x.y" })).status).toBe(401);
    // The conversation belongs to another agent of the same workspace.
    const foreign = await rate("up", {
      agent: otherAgentId,
      token: issueVisitorToken(
        { workspaceId, agentId: otherAgentId, conversationId },
        visitorId,
      ),
    });
    expect(foreign.status).toBe(404);
    expect((await read()).csat).toBe("down");
  });
});
