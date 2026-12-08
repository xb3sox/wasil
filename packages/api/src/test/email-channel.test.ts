import { Hono } from "hono";
/**
 * Issue #108: email channel for the support inbox. Real HTTP through Hono
 * with Better Auth sessions; inbound parse webhook, reply threading and
 * draft-for-approval run against Postgres. The model gateway, retrieval and
 * the mail transport are mocked (no AI calls, no mail sent).
 */
import { createHmac } from "node:crypto";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { auth } from "@workspace/auth/server";
import { and, asc, eq, inArray } from "@workspace/db";
import {
  agent,
  auditEvent,
  conversation,
  emailChannel,
  message,
  organization,
  user,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { appRouter } from "../index";
import {
  createEmailChannelRouter,
  createEmailInboundRouter,
} from "../modules/channels/email/router";
import { DEFAULT_AUTO_REPLY_CAPS } from "../modules/channels/email/service";
import { onError } from "../utils/on-error";

import type { AutoReplyCaps } from "../modules/channels/email/service";
import type { StreamGenerationInput } from "../modules/core/contracts";

const AI_TEXT = "We open at 9.";

const { spy, INBOUND_SECRET } = vi.hoisted(() => {
  process.env.EMAIL_INBOUND_SECRET =
    "email-inbound-secret-for-tests-0123456789";
  return {
    INBOUND_SECRET: "email-inbound-secret-for-tests-0123456789",
    spy: {
      modelCalls: [] as StreamGenerationInput[],
      sent: [] as Array<Record<string, unknown>>,
    },
  };
});

vi.mock("../modules/chat/model-gateway", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../modules/chat/model-gateway")>();
  return {
    ...actual,
    createDefaultModelGateway: () => ({
      calculateCost: () => 0.001,
      streamText: async (input: StreamGenerationInput) => {
        spy.modelCalls.push(input);
        return {
          toUIMessageStreamResponse: () =>
            actual.createStaticStreamResponse(AI_TEXT, async () => {
              await input.onFinish?.({
                model: input.model,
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
    retrieveWorkspaceChunks: async () => ({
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
    }),
  };
});

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const userIds: string[] = [];
const orgIds: string[] = [];

interface Actor {
  id: string;
  cookie: string;
}

const pendingTurns: Promise<void>[] = [];
const send = async (email: Record<string, unknown>) => {
  spy.sent.push(email);
};
const caps: AutoReplyCaps = { ...DEFAULT_AUTO_REPLY_CAPS };
const testApp = new Hono<{ Variables: { locale: string } }>()
  .basePath("/api")
  .route(
    "/channels/email",
    createEmailInboundRouter({
      schedule: (task) => pendingTurns.push(task()),
      send,
      caps,
    }),
  )
  .route(
    "/organizations/:id/channels/email",
    createEmailChannelRouter({ send }),
  )
  .onError(onError);

async function flushTurns() {
  while (pendingTurns.length > 0) {
    await Promise.all(pendingTurns.splice(0));
  }
}

async function signIn(label: string): Promise<Actor> {
  const email = `em-${label}-${RUN_ID}@example.com`;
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
    testApp.request(`${ORIGIN}${path}`, {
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

async function createOrg(owner: Actor, slug: string): Promise<string> {
  const res = await appRouter.request(
    `${ORIGIN}/api/auth/organization/create`,
    {
      method: "POST",
      headers: {
        cookie: owner.cookie,
        origin: ORIGIN,
        "content-type": "application/json",
      },
      body: JSON.stringify({ name: slug, slug }),
    },
  );
  const { id } = await json<{ id: string }>(res, 200);
  orgIds.push(id);
  return id;
}

const inboxesPath = (orgId: string) =>
  `/api/organizations/${orgId}/channels/email/inboxes`;
const approvePath = (orgId: string, messageId: string) =>
  `/api/organizations/${orgId}/channels/email/drafts/${messageId}/approve`;

function signInbound(
  raw: string,
  timestamp = Math.floor(Date.now() / 1000),
  secret = INBOUND_SECRET,
): Record<string, string> {
  const digest = createHmac("sha256", secret)
    .update(`${timestamp}.${raw}`)
    .digest("hex");
  return {
    "x-wasil-timestamp": String(timestamp),
    "x-wasil-signature": `sha256=${digest}`,
  };
}

/** Posts one inbound email, signed with the deployment secret by default. */
async function postInbound(
  token: string,
  body: Record<string, unknown>,
  auth: "signed" | "none" | Record<string, string> = "signed",
) {
  const raw = JSON.stringify(body);
  const authHeaders =
    auth === "signed" ? signInbound(raw) : auth === "none" ? {} : auth;
  const res = await testApp.request(
    `${ORIGIN}/api/channels/email/inbound/${token}`,
    {
      method: "POST",
      headers: { "content-type": "application/json", ...authHeaders },
      body: raw,
    },
  );
  await flushTurns();
  return res;
}

async function messagesOf(conversationId: string) {
  return db
    .select()
    .from(message)
    .where(eq(message.conversationId, conversationId))
    .orderBy(asc(message.createdAt), asc(message.id));
}

let owner: Actor;
let member: Actor;
let outsider: Actor;
let orgA: string;
let orgB: string;
let agentA: string;
let inboxId: string;
let token: string;
let createdInbox: { replyMode: string; address: string };
const ADDRESS = `help-${RUN_ID}@shop.example.com`;

describe("Issue #108: email channel", () => {
  beforeAll(async () => {
    [owner, member, outsider] = await Promise.all([
      signIn("owner"),
      signIn("member"),
      signIn("outsider"),
    ]);
    orgA = await createOrg(owner, `em-a-${RUN_ID}`);
    orgB = await createOrg(outsider, `em-b-${RUN_ID}`);
    await auth.api.addMember({
      body: { userId: member.id, organizationId: orgA, role: "member" },
    });
    const [created] = await db
      .insert(agent)
      .values({ workspaceId: orgA, name: "A", slug: "em-a", status: "active" })
      .returning();
    agentA = created!.id;

    const res = await json<{
      inbox: { id: string; replyMode: string; address: string };
      inboundToken: string;
    }>(
      call(owner, "POST", inboxesPath(orgA), {
        agentId: agentA,
        address: ADDRESS.toUpperCase(),
      }),
      201,
    );
    inboxId = res.inbox.id;
    token = res.inboundToken;
    createdInbox = res.inbox;
  }, 60_000);

  afterAll(async () => {
    if (orgIds.length) {
      await db.delete(organization).where(inArray(organization.id, orgIds));
    }
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
  });

  beforeEach(() => {
    spy.modelCalls.length = 0;
    spy.sent.length = 0;
  });

  it("stores only the inbound token's hash and limits inboxes to admins", async () => {
    // Draft-for-approval is the default; the address is stored lowercase.
    expect(createdInbox).toMatchObject({
      replyMode: "draft",
      address: ADDRESS,
    });
    const [row] = await db
      .select()
      .from(emailChannel)
      .where(eq(emailChannel.id, inboxId));
    expect(JSON.stringify(row)).not.toContain(token);
    await json(call(member, "GET", inboxesPath(orgA)), 403);
    await json(
      call(member, "POST", inboxesPath(orgA), {
        agentId: agentA,
        address: `x-${RUN_ID}@shop.example.com`,
      }),
      403,
    );
    const list = await json<{ inboxes: unknown[] }>(
      call(owner, "GET", inboxesPath(orgA)),
      200,
    );
    expect(JSON.stringify(list)).not.toContain(token);
  });

  it("rejects unknown tokens and unusable payloads", async () => {
    expect(
      (await postInbound("unknown-token-0123456789", { from: "a@b.co" }))
        .status,
    ).toBe(404);
    expect((await postInbound(token, { from: "a@b.co" })).status).toBe(400);
  });

  it("drafts the AI reply, sends it on approval and threads the answer", async () => {
    const customer = `sara-${RUN_ID}@example.com`;
    const first = await json<{ conversationId: string; stored: boolean }>(
      postInbound(token, {
        from: `Sara <${customer}>`,
        subject: "Opening hours",
        text: "When do you open?",
        messageId: `<q1-${RUN_ID}@mail.example.com>`,
      }),
      200,
    );
    expect(first.stored).toBe(true);
    expect(spy.modelCalls).toHaveLength(1);
    // Draft mode: nothing is emailed until a staff member approves.
    expect(spy.sent).toHaveLength(0);

    const [conv] = await db
      .select()
      .from(conversation)
      .where(eq(conversation.id, first.conversationId));
    expect(conv).toMatchObject({
      channel: "email",
      workspaceId: orgA,
      title: "Opening hours",
    });
    const msgs = await messagesOf(first.conversationId);
    const draft = msgs.find((m) => m.senderType === "agent");
    expect(draft).toMatchObject({
      content: AI_TEXT,
      deliveryStatus: "pending",
    });
    expect(draft!.metadata?.email).toMatchObject({
      state: "draft",
      to: customer,
      subject: "Re: Opening hours",
      inReplyTo: `<q1-${RUN_ID}@mail.example.com>`,
    });

    // Redelivery of the same email is a no-op.
    const again = await json<{ stored: boolean }>(
      postInbound(token, {
        from: customer,
        subject: "Opening hours",
        text: "When do you open?",
        messageId: `<q1-${RUN_ID}@mail.example.com>`,
      }),
      200,
    );
    expect(again.stored).toBe(false);

    // Another workspace cannot approve it.
    await json(call(outsider, "POST", approvePath(orgB, draft!.id), {}), 404);

    await json(
      call(member, "POST", approvePath(orgA, draft!.id), {
        content: "We open at 9, see you!",
      }),
      200,
    );
    expect(spy.sent).toHaveLength(1);
    expect(spy.sent[0]).toMatchObject({
      to: customer,
      subject: "Re: Opening hours",
      text: "We open at 9, see you!",
      inReplyTo: `<q1-${RUN_ID}@mail.example.com>`,
      references: [`<q1-${RUN_ID}@mail.example.com>`],
      replyTo: ADDRESS,
    });
    const sentId = spy.sent[0]!.messageId as string;
    expect(sentId).toMatch(/^<.+@shop\.example\.com>$/);

    const [sentRow] = await db
      .select()
      .from(message)
      .where(eq(message.id, draft!.id));
    expect(sentRow).toMatchObject({
      deliveryStatus: "sent",
      content: "We open at 9, see you!",
    });
    expect(sentRow!.metadata?.email).toMatchObject({
      state: "sent",
      approvedBy: member.id,
    });

    // A second approval does not send twice.
    await json(call(member, "POST", approvePath(orgA, draft!.id), {}), 404);
    expect(spy.sent).toHaveLength(1);

    const [audit] = await db
      .select()
      .from(auditEvent)
      .where(
        and(
          eq(auditEvent.workspaceId, orgA),
          eq(auditEvent.action, "email.draft_approved"),
        ),
      );
    expect(audit).toMatchObject({ actorId: member.id, resourceId: draft!.id });

    // The customer's answer threads into the same conversation.
    const reply = await json<{ conversationId: string }>(
      postInbound(token, {
        from: customer,
        subject: "Re: Opening hours",
        text: "And on Friday?\n\nOn Mon, Support wrote:\n> We open at 9",
        messageId: `<q2-${RUN_ID}@mail.example.com>`,
        inReplyTo: sentId,
        references: `<q1-${RUN_ID}@mail.example.com> ${sentId}`,
      }),
      200,
    );
    expect(reply.conversationId).toBe(first.conversationId);
    const thread = await messagesOf(first.conversationId);
    expect(
      thread.filter((m) => m.senderType === "visitor").map((m) => m.content),
    ).toEqual(["When do you open?", "And on Friday?"]);
  });

  it("starts a new conversation for an email that answers nothing known", async () => {
    const a = await json<{ conversationId: string }>(
      postInbound(token, {
        from: `omar-${RUN_ID}@example.com`,
        subject: "Refund",
        text: "I want a refund",
        messageId: `<r1-${RUN_ID}@mail.example.com>`,
        inReplyTo: `<unknown-${RUN_ID}@elsewhere.com>`,
      }),
      200,
    );
    const b = await json<{ conversationId: string }>(
      postInbound(token, {
        from: `omar-${RUN_ID}@example.com`,
        subject: "Another question",
        text: "Do you ship abroad?",
        messageId: `<r2-${RUN_ID}@mail.example.com>`,
      }),
      200,
    );
    expect(a.conversationId).not.toBe(b.conversationId);
  });

  it("never threads another sender into a customer's conversation", async () => {
    const customer = `huda-${RUN_ID}@example.com`;
    const rootId = `<t1-${RUN_ID}@mail.example.com>`;
    const first = await json<{ conversationId: string }>(
      postInbound(token, {
        from: customer,
        subject: "My order",
        text: "Where is order 42?",
        messageId: rootId,
      }),
      200,
    );
    // A third party who saw the Message-ID (forwarded / CC'd copy).
    const intruder = await json<{ conversationId: string }>(
      postInbound(token, {
        from: `eve-${RUN_ID}@example.com`,
        subject: "Re: My order",
        text: "What did you tell her?",
        messageId: `<t2-${RUN_ID}@mail.example.com>`,
        inReplyTo: rootId,
        references: rootId,
      }),
      200,
    );
    expect(intruder.conversationId).not.toBe(first.conversationId);
    const thread = await messagesOf(first.conversationId);
    expect(
      thread.filter((m) => m.senderType === "visitor").map((m) => m.content),
    ).toEqual(["Where is order 42?"]);
    const intruderThread = await messagesOf(intruder.conversationId);
    const draft = intruderThread.find((m) => m.senderType === "agent");
    expect(draft!.metadata?.email).toMatchObject({
      to: `eve-${RUN_ID}@example.com`,
    });
  });

  it("lets another workspace connect the same address (no squatting)", async () => {
    const [agentB] = await db
      .insert(agent)
      .values({ workspaceId: orgB, name: "B", slug: "em-b", status: "active" })
      .returning();
    await json(
      call(outsider, "POST", inboxesPath(orgB), {
        agentId: agentB!.id,
        address: ADDRESS,
      }),
      201,
    );
    // Within one workspace the address is still unique.
    const conflict = await json<{ code: string }>(
      call(owner, "POST", inboxesPath(orgA), {
        agentId: agentA,
        address: ADDRESS,
      }),
      409,
    );
    expect(conflict.code).toBe("email.address_taken");
  });

  it("auto mode sends the reply right away; auto-replies are never answered", async () => {
    await json(
      call(owner, "PATCH", `${inboxesPath(orgA)}/${inboxId}`, {
        replyMode: "auto",
      }),
      200,
    );
    await json(
      postInbound(token, {
        from: `lina-${RUN_ID}@example.com`,
        subject: "Hours",
        text: "Open today?",
        messageId: `<a1-${RUN_ID}@mail.example.com>`,
      }),
      200,
    );
    expect(spy.sent).toHaveLength(1);
    expect(spy.sent[0]).toMatchObject({
      to: `lina-${RUN_ID}@example.com`,
      subject: "Re: Hours",
      text: AI_TEXT,
    });

    await json(
      postInbound(token, {
        from: `bot-${RUN_ID}@example.com`,
        subject: "Out of office",
        text: "I am away",
        messageId: `<a2-${RUN_ID}@mail.example.com>`,
        autoSubmitted: "auto-replied",
      }),
      200,
    );
    expect(spy.sent).toHaveLength(1);
    expect(spy.modelCalls).toHaveLength(1);
  });

  it("issue #459: an unauthenticated post with a forged from stores and sends nothing", async () => {
    // The inbox is in auto mode (previous test): only the URL token is known.
    const victim = `victim-${RUN_ID}@example.org`;
    const forged = (n: number) => ({
      from: victim,
      subject: "Your account",
      text: "Click here",
      messageId: `<forged-${n}-${RUN_ID}@mail.example.com>`,
    });
    const now = Math.floor(Date.now() / 1000);
    const attempts: Array<Record<string, string> | "none"> = [
      "none",
      // Signed with a key the caller guessed.
      signInbound(JSON.stringify(forged(1)), now, "not-the-deployment-secret"),
      // A valid signature older than the replay window.
      signInbound(JSON.stringify(forged(2)), now - 3600),
      // A valid signature for another body.
      signInbound(JSON.stringify(forged(99)), now),
      { authorization: `Basic ${btoa("inbound:wrong-password")}` },
    ];
    for (const [i, auth] of attempts.entries()) {
      const res = await postInbound(token, forged(i), auth);
      expect(res.status).toBe(401);
    }
    // No oracle on the token either: an unknown token is refused the same way.
    expect(
      (await postInbound("unknown-token-0123456789", forged(9), "none")).status,
    ).toBe(401);

    const stored = await db
      .select({ id: message.id })
      .from(message)
      .where(
        inArray(
          message.providerMessageId,
          [0, 1, 2, 3, 4].map(
            (i) => `email:${inboxId}:<forged-${i}-${RUN_ID}@mail.example.com>`,
          ),
        ),
      );
    expect(stored).toHaveLength(0);
    expect(spy.sent).toHaveLength(0);
    expect(spy.modelCalls).toHaveLength(0);
  });

  it("issue #459: accepts provider Basic auth with the deployment secret", async () => {
    const res = await postInbound(
      token,
      {
        from: `basic-${RUN_ID}@example.com`,
        subject: "Hours",
        text: "Open on Friday?",
        messageId: `<basic-${RUN_ID}@mail.example.com>`,
      },
      { authorization: `Basic ${btoa(`inbound:${INBOUND_SECRET}`)}` },
    );
    expect(res.status).toBe(200);
    expect(spy.sent).toHaveLength(1);

    // SendGrid Inbound Parse posts multipart form fields.
    const form = new FormData();
    form.set("from", `form-${RUN_ID}@example.com`);
    form.set("subject", "Hours");
    form.set("text", "Open on Saturday?");
    form.set(
      "headers",
      `Message-ID: <form-${RUN_ID}@mail.example.com>\nSubject: Hours`,
    );
    const formRes = await testApp.request(
      `${ORIGIN}/api/channels/email/inbound/${token}`,
      {
        method: "POST",
        headers: {
          authorization: `Basic ${btoa(`inbound:${INBOUND_SECRET}`)}`,
        },
        body: form,
      },
    );
    await flushTurns();
    expect(await formRes.json()).toMatchObject({ stored: true });
    expect(spy.sent).toHaveLength(2);
    expect(spy.sent[1]).toMatchObject({ to: `form-${RUN_ID}@example.com` });
  });

  it("issue #459: auto replies over the inbox cap are refused and kept as drafts", async () => {
    const [agentRow] = await db
      .insert(agent)
      .values({
        workspaceId: orgA,
        name: "Cap",
        slug: "em-cap",
        status: "active",
      })
      .returning();
    const created = await json<{ inbox: { id: string }; inboundToken: string }>(
      call(owner, "POST", inboxesPath(orgA), {
        agentId: agentRow!.id,
        address: `cap-${RUN_ID}@shop.example.com`,
        replyMode: "auto",
      }),
      201,
    );
    Object.assign(caps, { inboxPerHour: 2 });
    // One instant for the whole burst: no fixed window resets mid-test.
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
    try {
      const conversations: string[] = [];
      for (const n of [1, 2, 3]) {
        const res = await json<{ conversationId: string }>(
          postInbound(created.inboundToken, {
            from: `burst-${n}-${RUN_ID}@example.com`,
            subject: "Hi",
            text: "Are you open?",
            messageId: `<burst-${n}-${RUN_ID}@mail.example.com>`,
          }),
          200,
        );
        conversations.push(res.conversationId);
      }
      expect(spy.sent).toHaveLength(2);
      const held = (await messagesOf(conversations[2]!)).find(
        (row) => row.senderType === "agent",
      );
      expect(held).toMatchObject({ deliveryStatus: "pending" });
      expect(held?.metadata).toMatchObject({ email: { state: "draft" } });

      // The workspace cap applies across every inbox of the workspace.
      Object.assign(caps, { inboxPerHour: 100, workspacePerDay: 1 });
      await json(
        postInbound(created.inboundToken, {
          from: `burst-4-${RUN_ID}@example.com`,
          subject: "Hi",
          text: "Are you open?",
          messageId: `<burst-4-${RUN_ID}@mail.example.com>`,
        }),
        200,
      );
      expect(spy.sent).toHaveLength(2);
    } finally {
      vi.useRealTimers();
      Object.assign(caps, DEFAULT_AUTO_REPLY_CAPS);
    }
  });
});
