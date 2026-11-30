/**
 * Issue #236: the public chat stream carries the reply text, never the
 * model's reasoning. Runs the real gateway against a mock model that emits
 * a reasoning part before its text.
 */
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { auth } from "@workspace/auth/server";
import { inArray } from "@workspace/db";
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

const REASONING = "SECRET-CHAIN-OF-THOUGHT";
const ANSWER = "We are open from nine to five.";

vi.mock("../modules/chat/model-gateway", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../modules/chat/model-gateway")>();
  return {
    ...actual,
    createDefaultModelGateway: () =>
      actual.createVercelModelGateway(
        () =>
          new MockLanguageModelV4({
            doStream: async () => ({
              stream: simulateReadableStream({
                chunks: [
                  { type: "reasoning-start" as const, id: "r1" },
                  {
                    type: "reasoning-delta" as const,
                    id: "r1",
                    delta: REASONING,
                  },
                  { type: "reasoning-end" as const, id: "r1" },
                  { type: "text-start" as const, id: "t1" },
                  { type: "text-delta" as const, id: "t1", delta: ANSWER },
                  { type: "text-end" as const, id: "t1" },
                  {
                    type: "finish" as const,
                    finishReason: { unified: "stop" as const, raw: undefined },
                    usage: {
                      inputTokens: {
                        total: 10,
                        noCache: 10,
                        cacheRead: undefined,
                        cacheWrite: undefined,
                      },
                      outputTokens: { total: 5, text: 5, reasoning: undefined },
                    },
                  },
                ],
              }),
            }),
          }),
      ),
  };
});

vi.mock("../modules/retrieval/retrieval-service", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../modules/retrieval/retrieval-service")
    >();
  return {
    ...actual,
    retrieveWorkspaceChunks: async () => ({
      chunks: [
        {
          chunkId: "chunk-fake",
          score: 0.99,
          denseScore: 0.99,
          content: "Opening hours: nine to five.",
          sourceId: "src-fake",
        },
      ],
      maxDenseScore: 0.99,
      retrievalMs: 1,
    }),
  };
});

const ORIGIN = "http://localhost:3000";
const SITE = "https://shop.parts-example.com";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const orgIds: string[] = [];
const userIds: string[] = [];

describe("public chat stream parts", () => {
  let found: typeof agent.$inferSelect;
  let conversationId = "";
  const visitorId = `vis_parts${RUN_ID}`;

  beforeAll(async () => {
    const signUp = await auth.api.signUpEmail({
      body: {
        email: `parts-${RUN_ID}@example.com`,
        password: "TestPassword123!",
        name: "Parts Owner",
      },
    });
    userIds.push(signUp.user.id);
    const org = await auth.api.createOrganization({
      body: {
        name: `Parts Org ${RUN_ID}`,
        slug: `parts-${RUN_ID}`,
        userId: signUp.user.id,
      },
    });
    if (!org) throw new Error("Failed to create test organization");
    orgIds.push(org.id);
    const [created] = await db
      .insert(agent)
      .values({
        workspaceId: org.id,
        name: "Parts",
        slug: `parts-${RUN_ID}`,
        status: "active",
      })
      .returning();
    if (!created) throw new Error("agent insert failed");
    found = created;
    await db
      .insert(allowedDomain)
      .values({ agentId: found.id, domain: new URL(SITE).host });
    const [conv] = await db
      .insert(conversation)
      .values({
        workspaceId: org.id,
        agentId: found.id,
        visitorId,
        channel: "widget",
      })
      .returning({ id: conversation.id });
    if (!conv) throw new Error("conversation insert failed");
    conversationId = conv.id;
  }, 30_000);

  afterAll(async () => {
    if (orgIds.length > 0) {
      await db.delete(organization).where(inArray(organization.id, orgIds));
    }
    if (userIds.length > 0) {
      await db.delete(user).where(inArray(user.id, userIds));
    }
  }, 30_000);

  it("the widget stream carries the reply text and drops reasoning parts", async () => {
    const res = await appRouter.request(
      `${ORIGIN}/api/widget/${found.id}/chat/stream`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: SITE,
          "x-visitor-token": issueVisitorToken(
            {
              workspaceId: found.workspaceId,
              agentId: found.id,
              conversationId,
            },
            visitorId,
          ),
        },
        body: JSON.stringify({
          conversationId,
          messages: [{ role: "user", content: "When are you open?" }],
        }),
      },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("x-conversation-id")).toBe(conversationId);
    expect(res.headers.get("x-visitor-token")).toEqual(expect.any(String));
    const body = await res.text();
    const frames = body
      .split("\n")
      .filter((line) => line.startsWith("data: {"))
      .map((line) => JSON.parse(line.slice(6)) as { type: string });

    expect(body).toContain("nine to five");
    expect(body).not.toContain(REASONING);
    expect(frames.some((f) => f.type.startsWith("reasoning"))).toBe(false);
    expect(frames.some((f) => f.type.startsWith("source"))).toBe(false);
    expect(body).toContain("data: [DONE]");
  });
});
