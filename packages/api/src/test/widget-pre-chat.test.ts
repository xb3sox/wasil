/**
 * Issue #56: per-agent pre-chat form. Only enabled fields are collected,
 * validated on the server, and stored on the conversation's contact (name,
 * email) and lead (name, phone, email). Chat turns run the real gateway
 * against a mock model.
 */
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as z from "zod";

import { auth } from "@workspace/auth/server";
import { and, eq, inArray } from "@workspace/db";
import {
  agent,
  allowedDomain,
  contact,
  conversation,
  lead,
  organization,
  user,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import {
  normalizeVisitorEmail,
  normalizeVisitorPhone,
} from "@workspace/shared/visitor-details";

import { appRouter } from "../index";
import { issueVisitorToken } from "../modules/widget/visitor-token";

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
                  { type: "text-start" as const, id: "t1" },
                  { type: "text-delta" as const, id: "t1", delta: "Hello." },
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
          content: "We are open from nine to five.",
          sourceId: "src-fake",
        },
      ],
      maxDenseScore: 0.99,
      retrievalMs: 1,
    }),
  };
});

const ORIGIN = "http://localhost:3000";
const SITE = "https://shop.prechat-example.com";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const orgIds: string[] = [];
const userIds: string[] = [];

const field = (enabled: boolean, required = false) => ({ enabled, required });

/** The 422 body: the owner's current form and per-field problems. */
const errorOf = async (res: Response) =>
  z
    .object({ code: z.string(), form: z.unknown(), errors: z.unknown() })
    .parse(await res.json());

const leadsOf = (conversationId: string) =>
  db.select().from(lead).where(eq(lead.conversationId, conversationId));

describe("visitor detail normalisation", () => {
  it("accepts Saudi local mobiles and E.164, as +E.164", () => {
    expect(normalizeVisitorPhone("0501234567")).toBe("+966501234567");
    expect(normalizeVisitorPhone("050 123 4567")).toBe("+966501234567");
    expect(normalizeVisitorPhone("501234567")).toBe("+966501234567");
    expect(normalizeVisitorPhone("966501234567")).toBe("+966501234567");
    expect(normalizeVisitorPhone("00966501234567")).toBe("+966501234567");
    expect(normalizeVisitorPhone("+966 50 123 4567")).toBe("+966501234567");
    expect(normalizeVisitorPhone("٠٥٠١٢٣٤٥٦٧")).toBe("+966501234567");
    expect(normalizeVisitorPhone("+44 20 7946 0958")).toBe("+442079460958");
    expect(normalizeVisitorPhone("0044 20 7946 0958")).toBe("+442079460958");
    // Saudi landlines in local form (Riyadh 011, Jeddah 012).
    expect(normalizeVisitorPhone("011 234 5678")).toBe("+966112345678");
    expect(normalizeVisitorPhone("012-345-6789")).toBe("+966123456789");
  });

  it("rejects what is not a phone number", () => {
    for (const bad of [
      "12345",
      "0401234567",
      "0181234567",
      "112345678",
      "phone",
      "+0123456789",
      "+1",
    ]) {
      expect(normalizeVisitorPhone(bad)).toBeNull();
    }
  });

  it("lowercases valid emails and rejects malformed ones", () => {
    expect(normalizeVisitorEmail("a.b+c@sub.example.sa")).toBe(
      "a.b+c@sub.example.sa",
    );
    expect(normalizeVisitorEmail(" Sara@Example.COM ")).toBe(
      "sara@example.com",
    );
    for (const bad of [
      "sara",
      "sara@",
      "sara@example",
      "a b@example.com",
      "a@example,com.org",
      "alice..smith@example.com",
      "a\\b@example.com",
      "a\u0000b@example.com",
      ".alice@example.com",
      "a@-example.com",
    ]) {
      expect(normalizeVisitorEmail(bad)).toBeNull();
    }
  });
});

describe("pre-chat form through the widget routes", () => {
  let cookie = "";
  let workspaceId = "";
  let agentId = "";

  const patchForm = (preChatForm: unknown) =>
    appRouter.request(
      `${ORIGIN}/api/organizations/${workspaceId}/agents/${agentId}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json", origin: ORIGIN, cookie },
        body: JSON.stringify({ preChatForm }),
      },
    );

  const startTurn = (body: Record<string, unknown>, token?: string) =>
    appRouter.request(`${ORIGIN}/api/widget/${agentId}/chat/stream`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: SITE,
        ...(token ? { "x-visitor-token": token } : {}),
      },
      body: JSON.stringify({
        channel: "widget",
        messages: [{ role: "user", content: "When are you open?" }],
        ...body,
      }),
    });

  const conversationsOf = (visitorId: string) =>
    db
      .select({ id: conversation.id, contactId: conversation.contactId })
      .from(conversation)
      .where(
        and(
          eq(conversation.agentId, agentId),
          eq(conversation.visitorId, visitorId),
        ),
      );

  beforeAll(async () => {
    const email = `prechat-${RUN_ID}@example.com`;
    const signUp = await auth.api.signUpEmail({
      body: { email, password: PASSWORD, name: "Pre-chat Owner" },
    });
    userIds.push(signUp.user.id);
    await db
      .update(user)
      .set({ emailVerified: true })
      .where(eq(user.id, signUp.user.id));
    const signIn = await appRouter.request(`${ORIGIN}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ email, password: PASSWORD }),
    });
    cookie = signIn.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const org = await auth.api.createOrganization({
      body: {
        name: `Pre-chat Org ${RUN_ID}`,
        slug: `prechat-${RUN_ID}`,
        userId: signUp.user.id,
      },
    });
    if (!org) throw new Error("Failed to create test organization");
    workspaceId = org.id;
    orgIds.push(org.id);

    const res = await appRouter.request(
      `${ORIGIN}/api/organizations/${workspaceId}/agents`,
      {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, cookie },
        body: JSON.stringify({
          name: "Pre-chat Bot",
          slug: `prechat-bot-${RUN_ID}`,
          systemPrompt: "Answer from verified sources only.",
        }),
      },
    );
    if (res.status !== 201) throw new Error(`agent create ${res.status}`);
    agentId = z
      .object({ agent: z.object({ id: z.string() }) })
      .parse(await res.json()).agent.id;
    await db
      .update(agent)
      .set({ status: "active" })
      .where(eq(agent.id, agentId));
    await db
      .insert(allowedDomain)
      .values({ agentId, domain: new URL(SITE).host });
  }, 30_000);

  afterAll(async () => {
    if (orgIds.length > 0) {
      await db.delete(organization).where(inArray(organization.id, orgIds));
    }
    if (userIds.length > 0) {
      await db.delete(user).where(inArray(user.id, userIds));
    }
  }, 30_000);

  it("is off by default: details sent anyway are not stored", async () => {
    const config = await appRouter.request(
      `${ORIGIN}/api/widget/${agentId}/config`,
      { headers: { origin: SITE } },
    );
    expect(
      z
        .object({ agent: z.object({ preChatForm: z.null() }) })
        .safeParse(await config.json()).success,
    ).toBe(true);

    const visitorId = `vis_off${RUN_ID}`;
    const res = await startTurn({
      visitorId,
      visitor: { name: "Sara", phone: "0501234567" },
    });
    expect(res.status).toBe(200);
    await res.text();
    const [conv] = await conversationsOf(visitorId);
    expect(conv).toBeDefined();
    expect(await leadsOf(conv?.id ?? "")).toHaveLength(0);
    expect(conv?.contactId ?? null).toBeNull();
  });

  it("only owners' enabled fields are public, in order", async () => {
    const saved = await patchForm({
      enabled: true,
      fields: {
        name: field(true, true),
        email: field(false),
        phone: field(true),
      },
    });
    expect(saved.status).toBe(200);
    const config = await appRouter.request(
      `${ORIGIN}/api/widget/${agentId}/config`,
      { headers: { origin: SITE } },
    );
    const body = z
      .object({ agent: z.object({ preChatForm: z.unknown() }) })
      .parse(await config.json());
    expect(body.agent.preChatForm).toEqual({
      fields: [
        { key: "name", required: true },
        { key: "phone", required: false },
      ],
    });
  });

  it("refuses a new conversation without a required field, storing nothing", async () => {
    const visitorId = `vis_req${RUN_ID}`;
    const res = await startTurn({
      visitorId,
      visitor: { phone: "0501234567" },
    });
    expect(res.status).toBe(422);
    expect(await errorOf(res)).toEqual({
      code: "widget.prechat_invalid",
      form: {
        fields: [
          { key: "name", required: true },
          { key: "phone", required: false },
        ],
      },
      errors: { name: "required" },
    });
    expect(await conversationsOf(visitorId)).toHaveLength(0);
  });

  it("refuses an invalid phone or email", async () => {
    const badPhone = await startTurn({
      visitorId: `vis_bad${RUN_ID}`,
      visitor: { name: "Sara", phone: "12345" },
    });
    expect(badPhone.status).toBe(422);
    expect((await errorOf(badPhone)).errors).toEqual({ phone: "invalid" });

    await patchForm({
      enabled: true,
      fields: {
        name: field(false),
        email: field(true, true),
        phone: field(false),
      },
    });
    const badEmail = await startTurn({
      visitorId: `vis_bad${RUN_ID}`,
      visitor: { email: "sara@" },
    });
    expect(badEmail.status).toBe(422);
    // The form in the 422 is the owner's current one (changed above).
    expect(await errorOf(badEmail)).toEqual({
      code: "widget.prechat_invalid",
      form: { fields: [{ key: "email", required: true }] },
      errors: { email: "invalid" },
    });
  });

  it("stores enabled fields on the contact and lead; a disabled field is dropped", async () => {
    await patchForm({
      enabled: true,
      fields: {
        name: field(true, true),
        email: field(false),
        phone: field(true),
      },
    });
    const visitorId = `vis_ok${RUN_ID}`;
    const res = await startTurn({
      visitorId,
      visitor: {
        name: " Sara ",
        phone: "٠٥٠ ١٢٣ ٤٥٦٧",
        email: "not-asked@example.com",
      },
    });
    expect(res.status).toBe(200);
    // Tells the client to stop sending the answers.
    expect(res.headers.get("x-pre-chat-stored")).toBe("true");
    expect(await res.text()).toContain("Hello.");
    const conversationId = res.headers.get("x-conversation-id") ?? "";

    const [stored] = await leadsOf(conversationId);
    expect(stored).toMatchObject({
      workspaceId,
      agentId,
      name: "Sara",
      phone: "+966501234567",
      email: null,
      source: "widget",
      metadata: { capturedBy: "pre_chat" },
    });

    const [conv] = await conversationsOf(visitorId);
    const [linked] = await db
      .select()
      .from(contact)
      .where(eq(contact.id, conv?.contactId ?? ""));
    // The unverified phone stays on the lead, never on the contact.
    expect(linked).toMatchObject({
      workspaceId,
      name: "Sara",
      email: null,
      phone: null,
    });

    // The inbox thread shows the visitor's phone from the lead.
    const detail = await appRouter.request(
      `${ORIGIN}/api/organizations/${workspaceId}/inbox/conversations/${conversationId}`,
      { headers: { origin: ORIGIN, cookie } },
    );
    expect(detail.status).toBe(200);
    expect(
      z
        .object({
          conversation: z.object({ leadPhone: z.string().nullable() }),
        })
        .parse(await detail.json()).conversation.leadPhone,
    ).toBe("+966501234567");

    // Once the lead is stored, later answers do not overwrite it.
    const token = issueVisitorToken(
      { workspaceId, agentId, conversationId },
      visitorId,
    );
    const next = await startTurn(
      {
        conversationId,
        visitor: { name: "Someone Else", phone: "0551234567" },
      },
      token,
    );
    expect(next.status).toBe(200);
    await next.text();
    const after = await leadsOf(conversationId);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ name: "Sara", phone: "+966501234567" });
  });

  it("a later turn stores answers whose first save did not land, once", async () => {
    // A conversation started while the form was off: no lead yet.
    await patchForm({
      enabled: false,
      fields: { name: field(true), email: field(false), phone: field(true) },
    });
    const visitorId = `vis_retry${RUN_ID}`;
    const first = await startTurn({ visitorId });
    expect(first.status).toBe(200);
    await first.text();
    const conversationId = first.headers.get("x-conversation-id") ?? "";
    expect(await leadsOf(conversationId)).toHaveLength(0);

    await patchForm({
      enabled: true,
      fields: {
        name: field(true, true),
        email: field(false),
        phone: field(true),
      },
    });
    const token = issueVisitorToken(
      { workspaceId, agentId, conversationId },
      visitorId,
    );
    // Invalid answers on a later turn are not an error; nothing is stored.
    const invalid = await startTurn(
      { conversationId, visitor: { name: "Omar", phone: "12" } },
      token,
    );
    expect(invalid.status).toBe(200);
    expect(invalid.headers.get("x-pre-chat-stored")).toBeNull();
    await invalid.text();
    expect(await leadsOf(conversationId)).toHaveLength(0);

    const retry = await startTurn(
      { conversationId, visitor: { name: "Omar", phone: "011 234 5678" } },
      token,
    );
    expect(retry.status).toBe(200);
    expect(retry.headers.get("x-pre-chat-stored")).toBe("true");
    await retry.text();
    const [stored] = await leadsOf(conversationId);
    expect(stored).toMatchObject({ name: "Omar", phone: "+966112345678" });
  });

  it("rejects an owner setting with an unknown shape", async () => {
    const res = await patchForm({ enabled: true, fields: { name: true } });
    expect(res.status).toBe(422);
  });
});
