/**
 * Issue #524: AI handoffs to a workspace's Zendesk, HubSpot or Freshdesk.
 * Real HTTP through the app router with Better Auth sessions against
 * Postgres. Helpdesk APIs are a fake HTTP client answering from recorded
 * fixtures (no vendor is called); the model gateway and retrieval are mocked.
 */
import { createHmac } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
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
  chatwootMapping,
  conversation,
  helpdeskConnection,
  helpdeskTicket,
  message,
  organization,
  user,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { appRouter } from "../index";
import {
  executeConversationEscalation,
  executeGroundedChatTurn,
} from "../modules/chat/service";
import { decryptHelpdeskCredentials } from "../modules/escalation/helpdesk-service";
import { fakeHelpdeskHttp, helpdeskFixtureText } from "./fake-helpdesk-http";

import type { StreamGenerationInput } from "../modules/core/contracts";
import type { FakeRoute } from "./fake-helpdesk-http";

const spy = vi.hoisted(() => ({
  modelCalls: [] as StreamGenerationInput[],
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
        throw new Error("The model must not answer a handed-off conversation");
      },
    }),
  };
});

vi.mock("../modules/retrieval/retrieval-service", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../modules/retrieval/retrieval-service")
  >()),
  retrieveWorkspaceChunks: async () => ({
    chunks: [],
    maxDenseScore: 0,
    retrievalMs: 1,
  }),
}));

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const userIds: string[] = [];
const orgIds: string[] = [];

const ZD_TOKEN = `zd-api-token-${RUN_ID}`;
const ZD_SECRET_A = `zd-signing-secret-a-${RUN_ID}`;
const ZD_SECRET_B = `zd-signing-secret-b-${RUN_ID}`;
const HS_SECRET = `hs-client-secret-${RUN_ID}`;
const FD_SECRET = `fd-shared-secret-${RUN_ID}-0123456789`;

interface Actor {
  id: string;
  cookie: string;
}

interface ConnectionView {
  id: string;
  provider: string;
  accountId: string;
  enabled: boolean;
  email: string | null;
  hasWebhookSecret: boolean;
  webhookPath: string;
}

async function signIn(label: string): Promise<Actor> {
  const email = `hd-${label}-${RUN_ID}@example.com`;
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
): Promise<{ data: T; text: string }> {
  const r = await res;
  const text = await r.text();
  expect({ status: r.status, text }).toMatchObject({ status });
  return { data: JSON.parse(text) as T, text };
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
  const { data } = await json<{ id: string }>(res, 200);
  orgIds.push(data.id);
  return data.id;
}

const helpdeskPath = (orgId: string) =>
  `/api/organizations/${orgId}/channels/helpdesk`;
const webhookUrl = (connectionId: string) =>
  `${ORIGIN}/api/escalation/webhooks/helpdesk/${connectionId}`;

/** Routes helpdesk API calls of the code under test to recorded fixtures. */
function useFakeHelpdesk(routes: FakeRoute[]) {
  const http = fakeHelpdeskHttp(routes);
  vi.stubGlobal("fetch", http.fetchImpl);
  return http;
}

function postWebhook(
  connectionId: string,
  raw: string,
  headers: Record<string, string>,
) {
  return appRouter.request(webhookUrl(connectionId), {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: raw,
  });
}

function zendeskHeaders(secret: string, raw: string, at = new Date()) {
  const timestamp = at.toISOString().replace(/\.\d{3}Z$/, "Z");
  return {
    "x-zendesk-webhook-signature": createHmac("sha256", secret)
      .update(`${timestamp}${raw}`)
      .digest("base64"),
    "x-zendesk-webhook-signature-timestamp": timestamp,
  };
}

function hubspotHeaders(secret: string, uri: string, raw: string) {
  const timestamp = String(Date.now());
  return {
    "x-hubspot-signature-v3": createHmac("sha256", secret)
      .update(`POST${uri}${raw}${timestamp}`)
      .digest("base64"),
    "x-hubspot-request-timestamp": timestamp,
  };
}

async function seedConversation(
  workspaceId: string,
  agentId: string,
  texts: string[],
) {
  const [conv] = await db
    .insert(conversation)
    .values({
      workspaceId,
      agentId,
      visitorId: `vis-${crypto.randomUUID().slice(0, 8)}`,
      channel: "widget",
    })
    .returning();
  let at = Date.now() - texts.length * 1000;
  for (const [index, content] of texts.entries()) {
    at += 1000;
    await db.insert(message).values({
      conversationId: conv!.id,
      senderType: index % 2 === 0 ? "visitor" : "agent",
      content,
      createdAt: new Date(at),
    });
  }
  return conv!;
}

async function readConversation(id: string) {
  const [row] = await db
    .select()
    .from(conversation)
    .where(eq(conversation.id, id));
  return row!;
}

async function humanMessages(conversationId: string) {
  const rows = await db
    .select()
    .from(message)
    .where(
      and(
        eq(message.conversationId, conversationId),
        eq(message.senderType, "human"),
      ),
    )
    .orderBy(asc(message.createdAt));
  return rows.map((row) => row.content);
}

async function ticketOf(conversationId: string) {
  const [row] = await db
    .select()
    .from(helpdeskTicket)
    .where(eq(helpdeskTicket.conversationId, conversationId));
  return row;
}

let owner: Actor;
let member: Actor;
let outsider: Actor;
let orgA: string;
let orgB: string;
let agentA: typeof agent.$inferSelect;
let agentB: typeof agent.$inferSelect;
let connectionA: ConnectionView;
let convA: typeof conversation.$inferSelect;

const TRANSCRIPT = [
  "Hi, I ordered a lamp last week.",
  "Thanks! How can I help with your order?",
  "It arrived broken.",
  "Sorry to hear that. Do you have the order number?",
  "It is 1001.",
  "Thanks, I see order 1001.",
  "I want a refund, please let me talk to a person.",
];

describe("Issue #524: helpdesk handoffs", () => {
  beforeAll(async () => {
    [owner, member, outsider] = await Promise.all([
      signIn("owner"),
      signIn("member"),
      signIn("outsider"),
    ]);
    orgA = await createOrg(owner, `hd-a-${RUN_ID}`);
    orgB = await createOrg(outsider, `hd-b-${RUN_ID}`);
    await auth.api.addMember({
      body: { userId: member.id, organizationId: orgA, role: "member" },
    });
    [agentA, agentB] = await db
      .insert(agent)
      .values([
        {
          workspaceId: orgA,
          name: "A",
          slug: `hd-a-${RUN_ID}`,
          status: "active",
        },
        {
          workspaceId: orgB,
          name: "B",
          slug: `hd-b-${RUN_ID}`,
          status: "active",
        },
      ])
      .returning()
      .then((rows) => [rows[0]!, rows[1]!]);
  }, 60_000);

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    if (orgIds.length) {
      await db.delete(organization).where(inArray(organization.id, orgIds));
    }
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
  });

  describe("settings API", () => {
    it("is for the workspace's owner and admins only", async () => {
      const body = {
        provider: "zendesk",
        accountId: "acme-a",
        email: "agent@acme.test",
        apiToken: ZD_TOKEN,
      };
      await json(call(member, "PUT", helpdeskPath(orgA), body), 403);
      await json(call(member, "GET", helpdeskPath(orgA)), 403);
      await json(call(outsider, "PUT", helpdeskPath(orgA), body), 403);
      await json(call(outsider, "GET", helpdeskPath(orgA)), 403);
      const { data } = await json<{ connection: null }>(
        call(owner, "GET", helpdeskPath(orgA)),
        200,
      );
      expect(data.connection).toBeNull();
    });

    it("refuses an account id that is not a vendor subdomain", async () => {
      const { data } = await json<{ code: string }>(
        call(owner, "PUT", helpdeskPath(orgA), {
          provider: "zendesk",
          accountId: "evil.example.com/x",
          email: "agent@acme.test",
          apiToken: ZD_TOKEN,
        }),
        422,
      );
      expect(data.code).toBe("helpdesk.invalid_account");
    });

    it("stores the credentials encrypted and never returns them", async () => {
      const { data, text } = await json<{ connection: ConnectionView }>(
        call(owner, "PUT", helpdeskPath(orgA), {
          provider: "zendesk",
          accountId: "https://Acme-A.zendesk.com/agent/tickets",
          email: "agent@acme.test",
          apiToken: ZD_TOKEN,
          webhookSecret: ZD_SECRET_A,
        }),
        200,
      );
      connectionA = data.connection;
      expect(connectionA).toMatchObject({
        provider: "zendesk",
        accountId: "acme-a",
        enabled: true,
        email: "agent@acme.test",
        hasWebhookSecret: true,
        webhookPath: `/api/escalation/webhooks/helpdesk/${connectionA.id}`,
      });
      expect(text).not.toContain(ZD_TOKEN);
      expect(text).not.toContain(ZD_SECRET_A);

      const [row] = await db
        .select()
        .from(helpdeskConnection)
        .where(eq(helpdeskConnection.id, connectionA.id));
      expect(row!.credentialsEncrypted).toMatch(/^v1:/);
      expect(row!.credentialsEncrypted).not.toContain(ZD_TOKEN);
      expect(row!.credentialsEncrypted).not.toContain(ZD_SECRET_A);
      expect(decryptHelpdeskCredentials(row!)).toEqual({
        apiToken: ZD_TOKEN,
        email: "agent@acme.test",
        webhookSecret: ZD_SECRET_A,
      });
      // The envelope is bound to its workspace: it opens nowhere else.
      expect(() =>
        decryptHelpdeskCredentials({ ...row!, workspaceId: orgB }),
      ).toThrow("Failed to decrypt workspace secret");

      const audits = await db
        .select()
        .from(auditEvent)
        .where(
          and(
            eq(auditEvent.workspaceId, orgA),
            eq(auditEvent.action, "helpdesk.connected"),
          ),
        );
      expect(audits).toHaveLength(1);
      expect(JSON.stringify(audits)).not.toContain(ZD_TOKEN);
    });

    it("keeps the saved webhook secret when a token update leaves it empty", async () => {
      const rotated = `${ZD_TOKEN}-rotated`;
      const { data } = await json<{ connection: ConnectionView }>(
        call(owner, "PUT", helpdeskPath(orgA), {
          provider: "zendesk",
          accountId: "acme-a",
          email: "agent@acme.test",
          apiToken: rotated,
        }),
        200,
      );
      expect(data.connection.id).toBe(connectionA.id);
      expect(data.connection.hasWebhookSecret).toBe(true);
      const [row] = await db
        .select()
        .from(helpdeskConnection)
        .where(eq(helpdeskConnection.id, connectionA.id));
      expect(decryptHelpdeskCredentials(row!)).toEqual({
        apiToken: rotated,
        email: "agent@acme.test",
        webhookSecret: ZD_SECRET_A,
      });
      await json(
        call(owner, "PUT", helpdeskPath(orgA), {
          provider: "zendesk",
          accountId: "acme-a",
          email: "agent@acme.test",
          apiToken: ZD_TOKEN,
        }),
        200,
      );
    });
  });

  describe("Zendesk handoff", () => {
    it("opens a ticket with the full transcript and the contact", async () => {
      convA = await seedConversation(orgA, agentA.id, TRANSCRIPT);
      const http = useFakeHelpdesk([
        {
          method: "POST",
          url: "https://acme-a.zendesk.com/api/v2/tickets.json",
          status: 201,
          fixture: "zendesk-ticket-created",
        },
      ]);

      const result = await executeConversationEscalation({
        workspaceId: orgA,
        agentId: agentA.id,
        conversationId: convA.id,
        reason: "user_request",
        visitorEmail: "sara@example.com",
        visitorName: "Sara",
        locale: "en",
      });

      expect(result).toMatchObject({
        status: "escalated",
        handoffStatus: "queued",
        externalConversationId: "35436",
      });
      expect(http.requests).toHaveLength(1);
      const ticket = (
        http.requests[0]!.body as {
          ticket: { comment: { body: string; public: boolean } };
        }
      ).ticket;
      expect(http.requests[0]!.body).toMatchObject({
        ticket: {
          requester: { email: "sara@example.com", name: "Sara" },
          external_id: convA.id,
        },
      });
      expect(ticket.comment.public).toBe(false);
      // Every message, not only the last few.
      for (const text of TRANSCRIPT)
        expect(ticket.comment.body).toContain(text);

      expect(await ticketOf(convA.id)).toMatchObject({
        workspaceId: orgA,
        connectionId: connectionA.id,
        externalTicketId: "35436",
      });
      const conv = await readConversation(convA.id);
      expect(conv.status).toBe("escalated");
      expect(conv.handlingMode).toBe("human");
      const chatwoot = await db
        .select()
        .from(chatwootMapping)
        .where(eq(chatwootMapping.conversationId, convA.id));
      expect(chatwoot).toEqual([]);
    });

    it("forwards the visitor's next message to the ticket, not to the AI", async () => {
      const http = useFakeHelpdesk([
        {
          method: "PUT",
          url: "https://acme-a.zendesk.com/api/v2/tickets/35436.json",
          fixture: "zendesk-ticket-updated",
        },
      ]);
      const res = await executeGroundedChatTurn({
        foundAgent: agentA,
        workspaceId: orgA,
        visitorId: "",
        channel: "widget",
        conversationId: convA.id,
        messages: [{ role: "user", content: "Any news on my refund?" }],
        locale: "en",
      });
      await res.text();
      expect(res.headers.get("X-Escalated")).toBe("true");
      expect(spy.modelCalls).toHaveLength(0);
      expect(http.requests).toHaveLength(1);
      expect(http.requests[0]!.body).toEqual({
        ticket: {
          comment: {
            body: "Customer wrote (via the AI assistant chat):\nAny news on my refund?",
            public: false,
          },
        },
      });
    });

    it("mirrors a signed agent reply once", async () => {
      const raw = helpdeskFixtureText("zendesk-event-comment-added-staff");
      const first = await json<{ applied: number }>(
        postWebhook(connectionA.id, raw, zendeskHeaders(ZD_SECRET_A, raw)),
        200,
      );
      expect(first.data.applied).toBe(1);
      const repeat = await json<{ deduplicated: number }>(
        postWebhook(connectionA.id, raw, zendeskHeaders(ZD_SECRET_A, raw)),
        200,
      );
      expect(repeat.data.deduplicated).toBe(1);
      expect(await humanMessages(convA.id)).toEqual([
        "Hi Sara, I have refunded your order. It shows in 3 days.",
      ]);

      // The customer's own comment is not mirrored back as a teammate reply.
      const customer = helpdeskFixtureText(
        "zendesk-event-comment-added-customer",
      );
      await json(
        postWebhook(
          connectionA.id,
          customer,
          zendeskHeaders(ZD_SECRET_A, customer),
        ),
        200,
      );
      expect(await humanMessages(convA.id)).toHaveLength(1);
    });

    it("refuses an unsigned, mis-signed or replayed-late delivery", async () => {
      const raw = helpdeskFixtureText("zendesk-event-status-solved");
      await json(postWebhook(connectionA.id, raw, {}), 401);
      await json(
        postWebhook(connectionA.id, raw, zendeskHeaders("wrong-secret", raw)),
        401,
      );
      await json(
        postWebhook(
          connectionA.id,
          raw,
          zendeskHeaders(ZD_SECRET_A, raw, new Date(Date.now() - 10 * 60_000)),
        ),
        401,
      );
      expect((await readConversation(convA.id)).status).toBe("escalated");
    });

    it("resumes the AI when the ticket is solved and hands back on reopen", async () => {
      const solved = helpdeskFixtureText("zendesk-event-status-solved");
      await json(
        postWebhook(
          connectionA.id,
          solved,
          zendeskHeaders(ZD_SECRET_A, solved),
        ),
        200,
      );
      let conv = await readConversation(convA.id);
      expect(conv.status).toBe("active");
      expect(conv.handlingMode).toBe("ai");

      const reopened = helpdeskFixtureText("zendesk-event-status-reopened");
      await json(
        postWebhook(
          connectionA.id,
          reopened,
          zendeskHeaders(ZD_SECRET_A, reopened),
        ),
        200,
      );
      conv = await readConversation(convA.id);
      expect(conv.status).toBe("escalated");
    });
  });

  describe("tenancy", () => {
    let connectionB: ConnectionView;

    it("another workspace's helpdesk never reaches this conversation", async () => {
      ({
        data: { connection: connectionB },
      } = await json<{ connection: ConnectionView }>(
        call(outsider, "PUT", helpdeskPath(orgB), {
          provider: "zendesk",
          accountId: "acme-b",
          email: "agent@acme-b.test",
          apiToken: `${ZD_TOKEN}-b`,
          webhookSecret: ZD_SECRET_B,
        }),
        200,
      ));
      const before = await humanMessages(convA.id);

      // B's own, validly signed delivery naming A's ticket id: no match.
      const raw = helpdeskFixtureText("zendesk-event-comment-added-staff");
      const { data } = await json<{ applied: number; ignored: number }>(
        postWebhook(connectionB.id, raw, zendeskHeaders(ZD_SECRET_B, raw)),
        200,
      );
      expect(data).toMatchObject({ applied: 0, ignored: 1 });
      // B's secret on A's webhook URL: refused.
      await json(
        postWebhook(connectionA.id, raw, zendeskHeaders(ZD_SECRET_B, raw)),
        401,
      );
      expect(await humanMessages(convA.id)).toEqual(before);

      // B's owner cannot read, change or remove A's helpdesk.
      await json(call(outsider, "GET", helpdeskPath(orgA)), 403);
      await json(
        call(outsider, "PATCH", helpdeskPath(orgA), { enabled: false }),
        403,
      );
      await json(call(outsider, "DELETE", helpdeskPath(orgA)), 403);
      const [rowA] = await db
        .select()
        .from(helpdeskConnection)
        .where(eq(helpdeskConnection.workspaceId, orgA));
      expect(rowA?.enabled).toBe(true);
    });

    it("HubSpot: a closed ticket resumes the AI", async () => {
      const { data } = await json<{ connection: ConnectionView }>(
        call(outsider, "PUT", helpdeskPath(orgB), {
          provider: "hubspot",
          accountId: "48807704",
          apiToken: `pat-na1-${RUN_ID}`,
          webhookSecret: HS_SECRET,
        }),
        200,
      );
      // Another provider is a new connection: the Zendesk one is gone.
      expect(data.connection.id).not.toBe(connectionB.id);
      expect(
        await db
          .select()
          .from(helpdeskConnection)
          .where(eq(helpdeskConnection.id, connectionB.id)),
      ).toEqual([]);
      const hubspot = data.connection;

      const conv = await seedConversation(orgB, agentB.id, TRANSCRIPT);
      const http = useFakeHelpdesk([
        {
          method: "POST",
          url: "https://api.hubapi.com/crm/v3/objects/contacts/search",
          fixture: "hubspot-contact-search-found",
        },
        {
          method: "POST",
          url: "https://api.hubapi.com/crm/v3/objects/tickets",
          status: 201,
          fixture: "hubspot-ticket-created",
        },
      ]);
      await executeConversationEscalation({
        workspaceId: orgB,
        agentId: agentB.id,
        conversationId: conv.id,
        reason: "unsupported_query",
        visitorEmail: "sara@example.com",
        locale: "en",
      });
      expect(http.requests.map((r) => r.url)).toEqual([
        "https://api.hubapi.com/crm/v3/objects/contacts/search",
        "https://api.hubapi.com/crm/v3/objects/tickets",
      ]);
      expect(await ticketOf(conv.id)).toMatchObject({
        externalTicketId: "9901234",
      });
      expect((await readConversation(conv.id)).status).toBe("escalated");

      const raw = helpdeskFixtureText("hubspot-webhook-ticket-closed");
      await json(
        postWebhook(
          hubspot.id,
          raw,
          hubspotHeaders("wrong", webhookUrl(hubspot.id), raw),
        ),
        401,
      );
      const { data: result } = await json<{ applied: number }>(
        postWebhook(
          hubspot.id,
          raw,
          hubspotHeaders(HS_SECRET, webhookUrl(hubspot.id), raw),
        ),
        200,
      );
      expect(result.applied).toBe(1);
      expect((await readConversation(conv.id)).status).toBe("active");
    });

    it("Freshdesk: an agent reply arrives through the rule webhook", async () => {
      const { data } = await json<{ connection: ConnectionView }>(
        call(outsider, "PUT", helpdeskPath(orgB), {
          provider: "freshdesk",
          accountId: "acme-b.freshdesk.com",
          apiToken: `fd-key-${RUN_ID}`,
          webhookSecret: FD_SECRET,
        }),
        200,
      );
      const freshdesk = data.connection;
      expect(freshdesk.accountId).toBe("acme-b");

      const conv = await seedConversation(orgB, agentB.id, TRANSCRIPT);
      const http = useFakeHelpdesk([
        {
          method: "POST",
          url: "https://acme-b.freshdesk.com/api/v2/tickets",
          status: 201,
          fixture: "freshdesk-ticket-created",
        },
      ]);
      await executeConversationEscalation({
        workspaceId: orgB,
        agentId: agentB.id,
        conversationId: conv.id,
        reason: "frustration_detected",
        locale: "en",
      });
      expect(http.requests[0]!.body).toMatchObject({
        unique_external_id: `${orgB}:${conv.visitorId}`,
      });

      const raw = helpdeskFixtureText("freshdesk-webhook-reply");
      await json(
        postWebhook(freshdesk.id, raw, { "x-wasil-webhook-secret": "wrong" }),
        401,
      );
      await json(
        postWebhook(freshdesk.id, raw, { "x-wasil-webhook-secret": FD_SECRET }),
        200,
      );
      expect(await humanMessages(conv.id)).toEqual([
        "Hi Sara,\nyour refund is on its way & should arrive in 3 days.",
      ]);
    });
  });

  describe("disabled and removed", () => {
    it("a disabled helpdesk takes no handoffs and refuses webhooks", async () => {
      const { data } = await json<{ connection: ConnectionView }>(
        call(owner, "PATCH", helpdeskPath(orgA), { enabled: false }),
        200,
      );
      expect(data.connection.enabled).toBe(false);

      const raw = helpdeskFixtureText("zendesk-event-comment-added-staff");
      await json(
        postWebhook(connectionA.id, raw, zendeskHeaders(ZD_SECRET_A, raw)),
        403,
      );

      // The deployment default (built-in inbox here) takes the handoff.
      const conv = await seedConversation(orgA, agentA.id, ["Help please"]);
      const http = useFakeHelpdesk([]);
      await executeConversationEscalation({
        workspaceId: orgA,
        agentId: agentA.id,
        conversationId: conv.id,
        reason: "user_request",
        locale: "en",
      });
      expect(http.requests).toEqual([]);
      expect(await ticketOf(conv.id)).toBeUndefined();
      expect((await readConversation(conv.id)).status).toBe("waiting");
    });

    it("unreadable credentials fall back to the built-in inbox", async () => {
      await json(
        call(owner, "PATCH", helpdeskPath(orgA), { enabled: true }),
        200,
      );
      // As after a vault key rotation: the envelope no longer opens.
      await db
        .update(helpdeskConnection)
        .set({ credentialsEncrypted: "v1:broken" })
        .where(eq(helpdeskConnection.id, connectionA.id));
      const { data } = await json<{
        connection: ConnectionView & { credentialsReadable: boolean };
      }>(call(owner, "GET", helpdeskPath(orgA)), 200);
      expect(data.connection.credentialsReadable).toBe(false);

      const conv = await seedConversation(orgA, agentA.id, ["Help please"]);
      const http = useFakeHelpdesk([]);
      await executeConversationEscalation({
        workspaceId: orgA,
        agentId: agentA.id,
        conversationId: conv.id,
        reason: "user_request",
        locale: "en",
      });
      expect(http.requests).toEqual([]);
      expect((await readConversation(conv.id)).status).toBe("waiting");
    });

    it("disconnecting removes the connection and its ticket mappings", async () => {
      await json(call(owner, "DELETE", helpdeskPath(orgA)), 200);
      await json(call(owner, "DELETE", helpdeskPath(orgA)), 404);
      expect(await ticketOf(convA.id)).toBeUndefined();
      const { data } = await json<{ connection: null }>(
        call(owner, "GET", helpdeskPath(orgA)),
        200,
      );
      expect(data.connection).toBeNull();
    });
  });
});
