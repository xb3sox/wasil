/**
 * Issue #54: handoff state machine — the AI pauses while a human handles the
 * conversation. Model gateway and retrieval are mocked so the tests can
 * assert that no AI work happens and can hold a stream open mid-generation.
 */
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { and, eq, inArray } from "@workspace/db";
import {
  agent,
  aiCostEvent,
  auditEvent,
  chatwootMapping,
  conversation,
  message,
  notification,
  organization,
  user,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import {
  executeConversationEscalation,
  executeGroundedChatTurn,
} from "../modules/chat/service";
import {
  canTransition,
  HANDOFF_TRANSITIONS,
  HandoffTransitionError,
  transitionConversation,
} from "../modules/escalation/handoff";

import type {
  IEscalationProvider,
  StreamGenerationInput,
} from "../modules/core/contracts";
import type {
  ConversationStatus,
  HandoffEvent,
} from "../modules/escalation/handoff";

const AI_TEXT = "Our opening hours are 9 to 5.";

const spy = vi.hoisted(() => ({
  modelCalls: [] as unknown[],
  retrievalCalls: 0,
  // When set, the mocked stream waits on it before finishing (onFinish).
  hold: null as Promise<void> | null,
}));

vi.mock("../modules/chat/model-gateway", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../modules/chat/model-gateway")>();
  return {
    ...actual,
    createDefaultModelGateway: () => ({
      calculateCost: () => 0.001,
      streamText: async (input: StreamGenerationInput) => {
        spy.modelCalls.push(input);
        const hold = spy.hold;
        return {
          toUIMessageStreamResponse: () =>
            actual.createStaticStreamResponse(AI_TEXT, async () => {
              if (hold) await hold;
              await input.onFinish?.({
                text: AI_TEXT,
                promptTokens: 10,
                completionTokens: 5,
                durationMs: 1,
                ttftMs: 1,
              });
            }),
          textStream: (async function* () {
            yield AI_TEXT;
          })(),
          getMetrics: async () => ({
            promptTokens: 10,
            completionTokens: 5,
            estimatedCostUsd: 0.001,
            latencyMs: 1,
          }),
        };
      },
    }),
  };
});

vi.mock("../modules/retrieval/retrieval-service", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../modules/retrieval/retrieval-service")
    >();
  return {
    ...actual,
    retrieveWorkspaceChunks: async () => {
      spy.retrievalCalls += 1;
      return {
        chunks: [
          {
            chunkId: "chunk-fake",
            score: 0.99,
            denseScore: 0.99,
            content: "Opening hours: 9 to 5.",
            sourceId: "src-fake",
          },
        ],
        maxDenseScore: 0.99,
        retrievalMs: 1,
      };
    },
  };
});

const RUN_ID = crypto.randomUUID().slice(0, 8);
const ORG_A = `i54-org-a-${RUN_ID}`;
const ORG_B = `i54-org-b-${RUN_ID}`;
const STAFF_1 = `i54-staff1-${RUN_ID}`;
const STAFF_2 = `i54-staff2-${RUN_ID}`;
const STATUSES: ConversationStatus[] = [
  "active",
  "waiting",
  "human_handling",
  "escalated",
  "closed",
];

let agentRow: typeof agent.$inferSelect;

async function seedConversation(status: ConversationStatus = "active") {
  const [row] = await db
    .insert(conversation)
    .values({
      workspaceId: ORG_A,
      agentId: agentRow.id,
      visitorId: `vis-${crypto.randomUUID().slice(0, 8)}`,
      channel: "widget",
      status,
      handlingMode: status === "active" || status === "closed" ? "ai" : "human",
    })
    .returning();
  return row!;
}

async function chatTurn(conversationId: string, content: string) {
  const res = await executeGroundedChatTurn({
    foundAgent: agentRow,
    workspaceId: ORG_A,
    visitorId: "",
    channel: "widget",
    conversationId,
    messages: [{ role: "user", content }],
    locale: "en",
  });
  return { res, body: await res.text() };
}

async function readConversation(id: string) {
  const [row] = await db
    .select()
    .from(conversation)
    .where(eq(conversation.id, id));
  return row!;
}

async function messagesOf(id: string) {
  return db
    .select()
    .from(message)
    .where(eq(message.conversationId, id))
    .orderBy(message.createdAt);
}

describe("Issue #54: handoff state machine", () => {
  beforeAll(async () => {
    await db.insert(organization).values(
      [ORG_A, ORG_B].map((id) => ({
        id,
        name: `I54 ${id}`,
        slug: id,
        createdAt: new Date(),
      })),
    );
    await db.insert(user).values(
      [STAFF_1, STAFF_2].map((id) => ({
        id,
        name: id,
        email: `${id}@example.com`,
        emailVerified: true,
      })),
    );
    const [created] = await db
      .insert(agent)
      .values({ workspaceId: ORG_A, name: "Handoff Agent", slug: "handoff" })
      .returning();
    agentRow = created!;
  });

  afterAll(async () => {
    await db
      .delete(organization)
      .where(inArray(organization.id, [ORG_A, ORG_B]));
    await db.delete(user).where(inArray(user.id, [STAFF_1, STAFF_2]));
  });

  beforeEach(() => {
    spy.modelCalls.length = 0;
    spy.retrievalCalls = 0;
    spy.hold = null;
  });

  it("allows exactly the transitions in the table and rejects the rest", async () => {
    const events = Object.keys(HANDOFF_TRANSITIONS) as HandoffEvent[];
    for (const event of events) {
      for (const from of STATUSES) {
        const conv = await seedConversation(from);
        const attempt = transitionConversation({
          workspaceId: ORG_A,
          conversationId: conv.id,
          event,
          actor: { type: "user", id: STAFF_1 },
        });
        if (canTransition(from, event)) {
          const to = HANDOFF_TRANSITIONS[event].to;
          await expect(attempt).resolves.toEqual({ from, to });
          const row = await readConversation(conv.id);
          expect(row.status).toBe(to);
          expect(row.handlingMode).toBe(
            to === "active" || to === "closed" ? "ai" : "human",
          );
          const system = (await messagesOf(conv.id)).filter(
            (m) => m.senderType === "system",
          );
          expect(system).toHaveLength(1);
          const audits = await db
            .select()
            .from(auditEvent)
            .where(
              and(
                eq(auditEvent.workspaceId, ORG_A),
                eq(auditEvent.resourceId, conv.id),
                eq(auditEvent.action, `conversation.${event}`),
              ),
            );
          expect(audits).toHaveLength(1);
          expect(audits[0]?.diff).toMatchObject({ from, to });
        } else {
          await expect(attempt).rejects.toBeInstanceOf(HandoffTransitionError);
          const row = await readConversation(conv.id);
          expect(row.status).toBe(from);
          expect(await messagesOf(conv.id)).toHaveLength(0);
        }
      }
    }
    // Spot-check the table itself against the issue's state model.
    expect(canTransition("active", "escalate")).toBe(true);
    expect(canTransition("waiting", "takeover")).toBe(true);
    expect(canTransition("human_handling", "takeover")).toBe(false);
    expect(canTransition("human_handling", "resume_ai")).toBe(true);
    expect(canTransition("closed", "takeover")).toBe(false);
  });

  it("stores visitor messages and makes no AI call while a human handles the conversation", async () => {
    for (const status of ["waiting", "human_handling"] as const) {
      const conv = await seedConversation(status);
      const before = await readConversation(conv.id);

      const { res, body } = await chatTurn(conv.id, "Hello, anyone there?");

      expect(res.status).toBe(200);
      expect(res.headers.get("X-Escalated")).toBe("true");
      expect(body).toContain("A teammate will reply here shortly.");
      expect(spy.modelCalls).toHaveLength(0);
      expect(spy.retrievalCalls).toBe(0);

      const msgs = await messagesOf(conv.id);
      expect(msgs.map((m) => m.senderType)).toEqual(["visitor"]);
      const after = await readConversation(conv.id);
      expect(after.status).toBe(status);
      expect(after.unreadCount).toBe(before.unreadCount + 1);
      expect(after.lastMessageAt.getTime()).toBeGreaterThanOrEqual(
        before.lastMessageAt.getTime(),
      );
    }
    const spend = await db
      .select()
      .from(aiCostEvent)
      .where(eq(aiCostEvent.workspaceId, ORG_A));
    expect(spend).toHaveLength(0);
  });

  it("serves the Arabic notice for an Arabic visitor", async () => {
    const conv = await seedConversation("human_handling");
    const res = await executeGroundedChatTurn({
      foundAgent: agentRow,
      workspaceId: ORG_A,
      visitorId: "",
      channel: "widget",
      conversationId: conv.id,
      messages: [{ role: "user", content: "مرحبا" }],
      locale: "ar",
    });
    expect(await res.text()).toContain("سيرد عليك أحد أعضاء فريقنا");
    expect(spy.modelCalls).toHaveLength(0);
  });

  it("answers with the AI in AI mode, and resumes after staff hands back", async () => {
    const conv = await seedConversation("human_handling");
    await transitionConversation({
      workspaceId: ORG_A,
      conversationId: conv.id,
      event: "resume_ai",
      actor: { type: "user", id: STAFF_1 },
    });

    const { res } = await chatTurn(conv.id, "What are your opening hours?");
    expect(res.headers.get("X-Escalated")).toBeNull();
    expect(spy.modelCalls).toHaveLength(1);
    const agentReplies = (await messagesOf(conv.id)).filter(
      (m) => m.senderType === "agent",
    );
    expect(agentReplies.map((m) => m.content)).toEqual([AI_TEXT]);
  });

  it("discards an in-flight AI reply when staff takes over mid-stream", async () => {
    const conv = await seedConversation("active");
    let release!: () => void;
    spy.hold = new Promise<void>((resolve) => {
      release = resolve;
    });

    const res = await executeGroundedChatTurn({
      foundAgent: agentRow,
      workspaceId: ORG_A,
      visitorId: "",
      channel: "widget",
      conversationId: conv.id,
      messages: [{ role: "user", content: "What are your opening hours?" }],
    });
    expect(spy.modelCalls).toHaveLength(1);
    const spendOf = async () =>
      (
        await db
          .select()
          .from(aiCostEvent)
          .where(eq(aiCostEvent.agentId, agentRow.id))
      ).length;
    const spendBefore = await spendOf();
    const bodyPromise = res.text();

    await transitionConversation({
      workspaceId: ORG_A,
      conversationId: conv.id,
      event: "takeover",
      actor: { type: "user", id: STAFF_1 },
    });
    release();
    // The stream closes only after onFinish (persistence) has completed.
    await bodyPromise;
    // Tokens were spent, so spend is still recorded; the reply is not.
    expect(await spendOf()).toBe(spendBefore + 1);

    const msgs = await messagesOf(conv.id);
    expect(msgs.some((m) => m.senderType === "agent")).toBe(false);
    expect(msgs.map((m) => m.senderType)).toEqual(["visitor", "system"]);
    expect((await readConversation(conv.id)).status).toBe("human_handling");
  });

  it("lets exactly one of two concurrent takeovers win", async () => {
    const conv = await seedConversation("waiting");
    const results = await Promise.allSettled(
      [STAFF_1, STAFF_2].map((id) =>
        transitionConversation({
          workspaceId: ORG_A,
          conversationId: conv.id,
          event: "takeover",
          actor: { type: "user", id },
        }),
      ),
    );
    const won = results.filter((r) => r.status === "fulfilled");
    const lost = results.filter((r) => r.status === "rejected");
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect((lost[0] as PromiseRejectedResult).reason).toBeInstanceOf(
      HandoffTransitionError,
    );

    const row = await readConversation(conv.id);
    expect(row.status).toBe("human_handling");
    const winner = results[0]?.status === "fulfilled" ? STAFF_1 : STAFF_2;
    expect(row.assignedUserId).toBe(winner);
    const system = (await messagesOf(conv.id)).filter(
      (m) => m.senderType === "system",
    );
    expect(system).toHaveLength(1);
  });

  it("refuses a transition from another workspace", async () => {
    const conv = await seedConversation("waiting");
    await expect(
      transitionConversation({
        workspaceId: ORG_B,
        conversationId: conv.id,
        event: "takeover",
        actor: { type: "user", id: STAFF_2 },
      }),
    ).rejects.toMatchObject({ status: 404 });
    const row = await readConversation(conv.id);
    expect(row.status).toBe("waiting");
    expect(row.assignedUserId).toBeNull();
    expect(await messagesOf(conv.id)).toHaveLength(0);
  });

  it("reopens a resolved conversation in AI mode on a new visitor message", async () => {
    const conv = await seedConversation("closed");
    const { res } = await chatTurn(conv.id, "What are your opening hours?");
    expect(res.status).toBe(200);
    expect(spy.modelCalls).toHaveLength(1);
    const row = await readConversation(conv.id);
    expect(row.status).toBe("active");
    expect(row.handlingMode).toBe("ai");
    const msgs = await messagesOf(conv.id);
    expect(msgs.map((m) => m.senderType)).toEqual([
      "system",
      "visitor",
      "agent",
    ]);
  });

  it("built-in escalation (default) moves to waiting, records the reason and notifies staff", async () => {
    const conv = await seedConversation("active");
    const result = await executeConversationEscalation({
      workspaceId: ORG_A,
      agentId: agentRow.id,
      conversationId: conv.id,
      reason: "user_request",
      locale: "en",
    });
    expect(result).toMatchObject({
      status: "escalated",
      handoffStatus: "queued",
      externalConversationId: conv.id,
    });

    const row = await readConversation(conv.id);
    expect(row.status).toBe("waiting");
    expect(row.handlingMode).toBe("human");
    expect(row.escalationReason).toBe("user_request");
    const notes = await db
      .select()
      .from(notification)
      .where(eq(notification.resourceRef, conv.id));
    expect(notes).toHaveLength(1);
    expect(notes[0]?.type).toBe("escalation");
    const mappings = await db
      .select()
      .from(chatwootMapping)
      .where(eq(chatwootMapping.conversationId, conv.id));
    expect(mappings).toHaveLength(0);

    await chatTurn(conv.id, "Still waiting");
    expect(spy.modelCalls).toHaveLength(0);
  });

  it("keeps the Chatwoot path unchanged when that provider is selected", async () => {
    const conv = await seedConversation("active");
    const sent: string[] = [];
    const chatwoot: IEscalationProvider = {
      checkAvailability: async () => ({ available: true, onlineAgents: 2 }),
      createHandoff: async () => ({
        externalConversationId: `cw-${RUN_ID}`,
        inboxId: "inbox-1",
        status: "assigned",
        available: true,
        onlineAgents: 2,
      }),
      sendMessage: async (_ws, _ext, text) => {
        sent.push(text);
      },
      verifyWebhookSignature: () => true,
    };

    const result = await executeConversationEscalation({
      workspaceId: ORG_A,
      agentId: agentRow.id,
      conversationId: conv.id,
      reason: "user_request",
      chatwootAdapter: chatwoot,
    });
    expect(result).toMatchObject({
      status: "escalated",
      handoffStatus: "assigned",
      externalConversationId: `cw-${RUN_ID}`,
    });
    expect(result.statusMessage).toContain("Connecting you with a human");
    expect((await readConversation(conv.id)).status).toBe("escalated");
    const [mapping] = await db
      .select()
      .from(chatwootMapping)
      .where(eq(chatwootMapping.conversationId, conv.id));
    expect(mapping?.chatwootConversationId).toBe(`cw-${RUN_ID}`);

    const res = await executeGroundedChatTurn({
      foundAgent: agentRow,
      workspaceId: ORG_A,
      visitorId: "",
      channel: "widget",
      conversationId: conv.id,
      messages: [{ role: "user", content: "Forward me please" }],
      chatwootAdapter: chatwoot,
    });
    expect(res.headers.get("X-Escalated")).toBe("true");
    expect(await res.text()).toContain(
      "Your message has been sent to our human support team.",
    );
    expect(sent).toEqual(["Forward me please"]);
    expect(spy.modelCalls).toHaveLength(0);
  });
});
