import { Hono } from "hono";
/**
 * Issue #107: Messenger and Instagram DMs. Real HTTP through Hono with Better
 * Auth sessions; the Graph API is the real plain-fetch client over a fake
 * `fetch` that answers with recorded Graph responses (fixtures/meta), and the
 * webhook receives recorded deliveries signed like Meta signs them. Any real
 * call to graph.facebook.com fails the test. Model gateway and retrieval are
 * mocked (no AI calls); AI turns run through an injected scheduler so the
 * tests can await them.
 */
import { readFileSync } from "node:fs";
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
  contact,
  conversation,
  message,
  metaChannel,
  organization,
  user,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { appRouter } from "../index";
import { requestBodyLimit } from "../modules/abuse/body-limit";
import {
  createFetchMetaClient,
  metaSimulator,
  setMetaClientForTest,
} from "../modules/channels/meta/client";
import {
  setMetaAppConfigForTest,
  setMetaSimulatorEnabledForTest,
} from "../modules/channels/meta/config";
import { createMetaWebhookRouter } from "../modules/channels/meta/router";
import { decryptWorkspaceSecret } from "../modules/tools/secrets-vault";
import { computeMetaSignature } from "../modules/whatsapp/service";
import { onError } from "../utils/on-error";

import type { StreamGenerationInput } from "../modules/core/contracts";

const AI_TEXT = "We open at 9.";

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

// ---------------------------------------------------------------------------
// Recorded Graph API
// ---------------------------------------------------------------------------

type Json = Record<string, unknown>;

function fixture(name: string): Json {
  return JSON.parse(
    readFileSync(new URL(`./fixtures/meta/${name}.json`, import.meta.url), {
      encoding: "utf8",
    }),
  ) as Json;
}

type GraphRoute =
  | "code"
  | "extend"
  | "accounts"
  | "subscribe"
  | "unsubscribe"
  | "send";

interface GraphRequest {
  route: GraphRoute;
  method: string;
  path: string;
  token: string | null;
  query: Record<string, string>;
  body: Json | null;
}

const graph = {
  requests: [] as GraphRequest[],
  // Per-route queue of recorded answers that replace the default once.
  overrides: new Map<GraphRoute, Array<{ status: number; body: Json }>>(),
  // What `/me/accounts` answers for the next OAuth connect.
  pages: [] as Json[],
};

const DEFAULT_ANSWERS: Record<Exclude<GraphRoute, "accounts">, string> = {
  code: "oauth-access-token",
  extend: "oauth-long-lived-token",
  subscribe: "subscribed-apps",
  unsubscribe: "subscribed-apps",
  send: "send-message",
};

function override(route: GraphRoute, name: string, status: number) {
  const queue = graph.overrides.get(route) ?? [];
  queue.push({ status, body: fixture(name) });
  graph.overrides.set(route, queue);
}

function jsonResponse(status: number, body: Json): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function graphApi(url: string, init?: RequestInit): Promise<Response> {
  const parsed = new URL(url);
  if (parsed.hostname !== "graph.facebook.com") {
    throw new Error(`Unexpected Graph URL in test: ${url}`);
  }
  const path = parsed.pathname.replace(/^\/v\d+\.\d+/, "");
  const method = init?.method ?? "GET";
  let route: GraphRoute;
  if (path === "/oauth/access_token") {
    route =
      parsed.searchParams.get("grant_type") === "fb_exchange_token"
        ? "extend"
        : "code";
  } else if (path === "/me/accounts") {
    route = "accounts";
  } else if (/^\/\d+\/subscribed_apps$/.test(path)) {
    route = method === "DELETE" ? "unsubscribe" : "subscribe";
  } else if (/^\/\d+\/messages$/.test(path)) {
    route = "send";
  } else {
    throw new Error(`No recorded answer for ${method} ${path}`);
  }
  const headers = (init?.headers ?? {}) as Record<string, string>;
  graph.requests.push({
    route,
    method,
    path,
    token: headers.authorization?.replace(/^Bearer /, "") ?? null,
    query: Object.fromEntries(parsed.searchParams),
    body:
      typeof init?.body === "string" ? (JSON.parse(init.body) as Json) : null,
  });
  const queued = graph.overrides.get(route)?.shift();
  if (queued) return jsonResponse(queued.status, queued.body);
  if (route === "accounts") return jsonResponse(200, { data: graph.pages });
  return jsonResponse(200, fixture(DEFAULT_ANSWERS[route]));
}

const requestsOf = (route: GraphRoute) =>
  graph.requests.filter((r) => r.route === route);

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const RUN_DIGITS = `${Date.now()}`.slice(-7);
const APP_SECRET = `meta-app-secret-${RUN_ID}-0123456789`;
const VERIFY_TOKEN = `meta-verify-${RUN_ID}-abcdefgh`;
const META_CONFIG = {
  appId: "1517776481860111",
  appSecret: APP_SECRET,
  verifyToken: VERIFY_TOKEN,
  baseUrl: ORIGIN,
};
const userIds: string[] = [];
const orgIds: string[] = [];
let seq = 0;

interface Actor {
  id: string;
  cookie: string;
}

const pendingTurns: Promise<void>[] = [];
const webhookApp = new Hono<{ Variables: { locale: string } }>()
  .basePath("/api")
  .use(requestBodyLimit)
  .route(
    "/channels/meta",
    createMetaWebhookRouter({
      schedule: (task) => pendingTurns.push(task()),
    }),
  )
  .onError(onError);

async function flushTurns() {
  while (pendingTurns.length > 0) {
    await Promise.all(pendingTurns.splice(0));
  }
}

async function signIn(label: string): Promise<Actor> {
  const email = `meta-${label}-${RUN_ID}@example.com`;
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
      body:
        method === "GET" || method === "DELETE"
          ? undefined
          : JSON.stringify(body ?? {}),
    }),
  );
}

async function json<T = Json>(
  res: Response | Promise<Response>,
  status: number,
): Promise<T> {
  const r = await res;
  const text = await r.text();
  expect({ status: r.status, text }).toMatchObject({ status });
  return JSON.parse(text) as T;
}

async function createOrg(owner: Actor, slug: string): Promise<string> {
  const { id } = await json<{ id: string }>(
    call(owner, "POST", "/api/auth/organization/create", { name: slug, slug }),
    200,
  );
  orgIds.push(id);
  return id;
}

const metaPath = (orgId: string, rest: string) =>
  `/api/organizations/${orgId}/channels/meta${rest}`;
const inboxPath = (orgId: string, conversationId: string) =>
  `/api/organizations/${orgId}/inbox/conversations/${conversationId}`;

/** A fresh numeric Meta id (Page, Instagram account or customer). */
function metaId(prefix: string): string {
  seq += 1;
  return `${prefix}${RUN_DIGITS}${String(seq).padStart(4, "0")}`;
}

interface GrantedPage {
  id: string;
  token: string;
  igId: string;
}

function grantedPage(): GrantedPage {
  const id = metaId("10");
  return { id, token: `EAAGpage${id}token`, igId: metaId("1784") };
}

function accountsEntry(page: GrantedPage): Json {
  const [recorded] = fixture("me-accounts").data as Json[];
  return {
    ...recorded,
    id: page.id,
    access_token: page.token,
    instagram_business_account: { id: page.igId, username: "wasil.cafe" },
  };
}

async function startOAuth(owner: Actor, orgId: string, agentId: string) {
  const { url } = await json<{ url: string }>(
    call(owner, "POST", metaPath(orgId, "/oauth/start"), { agentId }),
    200,
  );
  return new URL(url);
}

function callback(actor: Actor, query: Record<string, string>) {
  return webhookApp.request(
    `${ORIGIN}/api/channels/meta/oauth/callback?${new URLSearchParams(query)}`,
    { headers: { cookie: actor.cookie } },
  );
}

/** Goes through the dialog: Meta returns with a code for `pages`. */
async function connectPages(
  owner: Actor,
  orgId: string,
  agentId: string,
  pages: GrantedPage[],
): Promise<URL> {
  const dialog = await startOAuth(owner, orgId, agentId);
  graph.pages = pages.map(accountsEntry);
  const res = await callback(owner, {
    code: `code-${metaId("")}`,
    state: dialog.searchParams.get("state")!,
  });
  expect(res.status).toBe(302);
  return new URL(res.headers.get("location")!);
}

async function channelOf(pageId: string) {
  const [row] = await db
    .select()
    .from(metaChannel)
    .where(eq(metaChannel.pageId, pageId));
  return row;
}

async function postSigned(
  payload: unknown,
  options: { secret?: string; signature?: string | null; raw?: string } = {},
): Promise<Response> {
  const raw = options.raw ?? JSON.stringify(payload);
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  const signature =
    options.signature === undefined
      ? computeMetaSignature(Buffer.from(raw), options.secret ?? APP_SECRET)
      : options.signature;
  if (signature !== null) headers["x-hub-signature-256"] = signature;
  const res = await webhookApp.request(`${ORIGIN}/api/channels/meta/webhook`, {
    method: "POST",
    headers,
    body: raw,
  });
  await flushTurns();
  return res;
}

/** A recorded delivery, re-addressed to an account, a customer and a mid. */
function recordedDm(
  name: string,
  opts: { accountId: string; senderId: string; at?: number; mid?: string },
): Json {
  const payload = fixture(name);
  const at = opts.at ?? Date.now();
  for (const entry of payload.entry as Json[]) {
    const recordedAccount = entry.id;
    entry.id = opts.accountId;
    for (const event of entry.messaging as Json[]) {
      const sender = event.sender as Json;
      const recipient = event.recipient as Json;
      // Echoes come from the account; everything else from the customer.
      const fromAccount = sender.id === recordedAccount;
      sender.id = fromAccount ? opts.accountId : opts.senderId;
      recipient.id = fromAccount ? opts.senderId : opts.accountId;
      event.timestamp = at;
      const msg = event.message as Json | undefined;
      const postback = event.postback as Json | undefined;
      const mid = opts.mid ?? `m_${metaId("")}`;
      if (msg?.mid) msg.mid = mid;
      if (postback?.mid) postback.mid = mid;
    }
  }
  return payload;
}

async function metaThread(
  workspaceId: string,
  channel: "messenger" | "instagram",
  senderId: string,
) {
  const convs = await db
    .select()
    .from(conversation)
    .where(
      and(
        eq(conversation.workspaceId, workspaceId),
        eq(conversation.channel, channel),
      ),
    );
  const conv = convs.find((c) => c.visitorId.endsWith(`:${senderId}`));
  if (!conv) return null;
  const messages = await db
    .select()
    .from(message)
    .where(eq(message.conversationId, conv.id))
    .orderBy(asc(message.createdAt), asc(message.id));
  return { conversation: conv, messages };
}

let ownerA: Actor;
let memberA: Actor;
let ownerB: Actor;
let orgA: string;
let orgB: string;
let slugA: string;
let agentA: string;
let agentB: string;
let pageA: GrantedPage;
let pageB: GrantedPage;
const realFetch = globalThis.fetch;

describe("Issue #107: Messenger and Instagram DMs", () => {
  beforeAll(async () => {
    // No test may reach the real Graph API.
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
      if (
        String(input instanceof Request ? input.url : input).includes(
          "facebook.com",
        )
      ) {
        throw new Error("Real Meta call in a test");
      }
      return realFetch(input, init);
    });
    setMetaClientForTest(
      createFetchMetaClient((url, init) => graphApi(url, init)),
    );
    setMetaAppConfigForTest(META_CONFIG);
    setMetaSimulatorEnabledForTest(false);

    [ownerA, memberA, ownerB] = await Promise.all([
      signIn("owner-a"),
      signIn("member-a"),
      signIn("owner-b"),
    ]);
    slugA = `meta-a-${RUN_ID}`;
    orgA = await createOrg(ownerA, slugA);
    orgB = await createOrg(ownerB, `meta-b-${RUN_ID}`);
    await auth.api.addMember({
      body: { userId: memberA.id, organizationId: orgA, role: "member" },
    });
    const agents = await db
      .insert(agent)
      .values([
        { workspaceId: orgA, name: "A", slug: "meta-a", status: "active" },
        { workspaceId: orgB, name: "B", slug: "meta-b", status: "active" },
      ])
      .returning();
    agentA = agents[0]!.id;
    agentB = agents[1]!.id;
    pageA = grantedPage();
    pageB = grantedPage();
    await connectPages(ownerA, orgA, agentA, [pageA]);
    await connectPages(ownerB, orgB, agentB, [pageB]);
  }, 60_000);

  afterAll(async () => {
    setMetaClientForTest(null);
    setMetaAppConfigForTest(undefined);
    setMetaSimulatorEnabledForTest(null);
    vi.unstubAllGlobals();
    if (orgIds.length) {
      await db.delete(organization).where(inArray(organization.id, orgIds));
    }
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
  });

  beforeEach(() => {
    spy.modelCalls.length = 0;
    graph.overrides.clear();
    metaSimulator.reset();
  });

  describe("connecting a Page", () => {
    it("sends the owner to Meta's dialog with a signed state and the messaging scopes", async () => {
      const dialog = await startOAuth(ownerA, orgA, agentA);
      expect(dialog.origin).toBe("https://www.facebook.com");
      expect(dialog.pathname).toMatch(/^\/v\d+\.\d+\/dialog\/oauth$/);
      expect(dialog.searchParams.get("client_id")).toBe(META_CONFIG.appId);
      expect(dialog.searchParams.get("redirect_uri")).toBe(
        `${ORIGIN}/api/channels/meta/oauth/callback`,
      );
      expect(dialog.searchParams.get("scope")?.split(",")).toEqual(
        expect.arrayContaining([
          "pages_messaging",
          "instagram_manage_messages",
          "pages_manage_metadata",
        ]),
      );
      expect(dialog.searchParams.get("state")).toMatch(/^[\w-]+\.[\w-]+$/);

      // Members cannot connect; an agent of another workspace is unknown.
      await json(
        call(memberA, "POST", metaPath(orgA, "/oauth/start"), {
          agentId: agentA,
        }),
        403,
      );
      await json(
        call(ownerA, "POST", metaPath(orgA, "/oauth/start"), {
          agentId: agentB,
        }),
        404,
      );
    });

    it("stores each granted Page with its Instagram account, token encrypted, and subscribes it", async () => {
      const row = await channelOf(pageA.id);
      expect(row).toMatchObject({
        workspaceId: orgA,
        agentId: agentA,
        pageName: "مقهى واصل",
        instagramAccountId: pageA.igId,
        instagramUsername: "wasil.cafe",
        status: "connected",
        sandbox: false,
      });
      expect(row!.pageTokenEncrypted).toMatch(/^v1:/);
      expect(row!.pageTokenEncrypted).not.toContain(pageA.token);
      expect(
        decryptWorkspaceSecret(
          orgA,
          `meta:${row!.id}:page_token`,
          row!.pageTokenEncrypted,
        ),
      ).toBe(pageA.token);

      // Code → short-lived token → long-lived token → Pages → subscription.
      const code = requestsOf("code").find(
        (r) =>
          r.query.redirect_uri === `${ORIGIN}/api/channels/meta/oauth/callback`,
      );
      expect(code?.query).toMatchObject({
        client_id: META_CONFIG.appId,
        client_secret: APP_SECRET,
      });
      expect(requestsOf("extend")[0]?.query).toMatchObject({
        grant_type: "fb_exchange_token",
        fb_exchange_token: fixture("oauth-access-token").access_token,
      });
      expect(requestsOf("accounts")[0]?.token).toBe(
        fixture("oauth-long-lived-token").access_token,
      );
      const subscribe = requestsOf("subscribe").find(
        (r) => r.path === `/${pageA.id}/subscribed_apps`,
      );
      expect(subscribe).toMatchObject({
        method: "POST",
        token: pageA.token,
        body: { subscribed_fields: "messages,messaging_postbacks" },
      });

      const list = await json<{ pages: Json[]; oauthConfigured: boolean }>(
        call(ownerA, "GET", metaPath(orgA, "/pages")),
        200,
      );
      expect(list.oauthConfigured).toBe(true);
      expect(list.pages).toEqual([
        expect.objectContaining({
          id: row!.id,
          pageId: pageA.id,
          instagramUsername: "wasil.cafe",
          status: "connected",
        }),
      ]);
      expect(JSON.stringify(list)).not.toContain(pageA.token);

      const [audit] = await db
        .select()
        .from(auditEvent)
        .where(
          and(
            eq(auditEvent.workspaceId, orgA),
            eq(auditEvent.action, "meta.page_connected"),
          ),
        );
      expect(audit?.resourceId).toBe(row!.id);
      expect(JSON.stringify(audit?.diff)).not.toContain(pageA.token);
    });

    it("returns to the channels page with the outcome", async () => {
      const page = grantedPage();
      const back = await connectPages(ownerA, orgA, agentA, [page]);
      expect(back.pathname).toBe(`/dashboard/${slugA}/settings/channels`);
      expect(Object.fromEntries(back.searchParams)).toEqual({
        meta: "connected",
        connected: "1",
        taken: "0",
        failed: "0",
      });
      await json(
        call(
          ownerA,
          "DELETE",
          metaPath(orgA, `/pages/${(await channelOf(page.id))!.id}`),
        ),
        200,
      );
    });

    it("refuses a forged, expired or someone else's state", async () => {
      const dialog = await startOAuth(ownerA, orgA, agentA);
      const state = dialog.searchParams.get("state")!;
      const [payload, signature] = state.split(".") as [string, string];
      const tampered = JSON.parse(
        Buffer.from(payload, "base64url").toString("utf8"),
      ) as Json;
      tampered.workspaceId = orgB;
      const forged = `${Buffer.from(JSON.stringify(tampered)).toString("base64url")}.${signature}`;
      const before = requestsOf("code").length;

      expect(
        (await callback(ownerA, { code: "c", state: forged })).status,
      ).toBe(400);
      expect((await callback(ownerA, { code: "c", state: "x.y" })).status).toBe(
        400,
      );
      // B's owner replays A's state: not their workspace, not their sign-in.
      expect((await callback(ownerB, { code: "c", state })).status).toBe(403);
      // A member of A cannot finish an admin's connect.
      expect((await callback(memberA, { code: "c", state })).status).toBe(403);
      expect(requestsOf("code")).toHaveLength(before);
    });

    it("keeps nothing when the owner declines or Meta refuses the code", async () => {
      const page = grantedPage();
      const dialog = await startOAuth(ownerA, orgA, agentA);
      const denied = await callback(ownerA, {
        error: "access_denied",
        state: dialog.searchParams.get("state")!,
      });
      expect(
        new URL(denied.headers.get("location")!).searchParams.get("meta"),
      ).toBe("denied");

      override("code", "error-code-used", 400);
      graph.pages = [accountsEntry(page)];
      const failed = await callback(ownerA, {
        code: "used-code",
        state: (await startOAuth(ownerA, orgA, agentA)).searchParams.get(
          "state",
        )!,
      });
      expect(
        new URL(failed.headers.get("location")!).searchParams.get("meta"),
      ).toBe("failed");
      expect(await channelOf(page.id)).toBeUndefined();
    });

    it("connects a Page for Messenger only when its Instagram account is linked elsewhere", async () => {
      // B's new Page reports A's Instagram account (it was relinked in Meta).
      const page = { ...grantedPage(), igId: pageA.igId };
      const back = await connectPages(ownerB, orgB, agentB, [page]);
      expect(back.searchParams.get("connected")).toBe("1");
      expect(await channelOf(page.id)).toMatchObject({
        workspaceId: orgB,
        instagramAccountId: null,
      });
      expect(await channelOf(pageA.id)).toMatchObject({
        instagramAccountId: pageA.igId,
      });
      await json(
        call(
          ownerB,
          "DELETE",
          metaPath(orgB, `/pages/${(await channelOf(page.id))!.id}`),
        ),
        200,
      );
    });

    it("returns to the channels page when the connect fails midway", async () => {
      const [gone] = await db
        .insert(agent)
        .values({
          workspaceId: orgA,
          name: "Gone",
          slug: `meta-gone-${RUN_ID}`,
          status: "active",
        })
        .returning();
      const dialog = await startOAuth(ownerA, orgA, gone!.id);
      await db.delete(agent).where(eq(agent.id, gone!.id));
      const page = grantedPage();
      graph.pages = [accountsEntry(page)];
      const res = await callback(ownerA, {
        code: "c",
        state: dialog.searchParams.get("state")!,
      });
      expect(res.status).toBe(302);
      const back = new URL(res.headers.get("location")!);
      expect(back.pathname).toBe(`/dashboard/${slugA}/settings/channels`);
      expect(back.searchParams.get("meta")).toBe("failed");
      expect(await channelOf(page.id)).toBeUndefined();
    });

    it("never moves a Page connected to another workspace", async () => {
      const back = await connectPages(ownerB, orgB, agentB, [pageA]);
      expect(back.searchParams.get("taken")).toBe("1");
      expect(back.searchParams.get("meta")).toBe("none");
      const row = await channelOf(pageA.id);
      expect(row).toMatchObject({ workspaceId: orgA, agentId: agentA });
      expect(
        decryptWorkspaceSecret(
          orgA,
          `meta:${row!.id}:page_token`,
          row!.pageTokenEncrypted,
        ),
      ).toBe(pageA.token);
    });

    it("answers 503 while the Meta app is not configured", async () => {
      setMetaAppConfigForTest(null);
      try {
        const res = await json<{ code: string }>(
          call(ownerA, "POST", metaPath(orgA, "/oauth/start"), {
            agentId: agentA,
          }),
          503,
        );
        expect(res.code).toBe("meta.not_configured");
        const hook = await postSigned(
          recordedDm("webhook-messenger-text", {
            accountId: pageA.id,
            senderId: metaId("67"),
          }),
        );
        expect(hook.status).toBe(503);
      } finally {
        setMetaAppConfigForTest(META_CONFIG);
      }
    });
  });

  describe("webhook", () => {
    it("answers Meta's verification handshake with the verify token only", async () => {
      const ok = await webhookApp.request(
        `${ORIGIN}/api/channels/meta/webhook?hub.mode=subscribe&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=1158201444`,
      );
      expect(ok.status).toBe(200);
      expect(await ok.text()).toBe("1158201444");
      const wrong = await webhookApp.request(
        `${ORIGIN}/api/channels/meta/webhook?hub.mode=subscribe&hub.verify_token=${VERIFY_TOKEN}x&hub.challenge=1158201444`,
      );
      expect(wrong.status).toBe(403);
    });

    it("refuses a missing, wrong or replayed-with-changes signature", async () => {
      const senderId = metaId("67");
      const dm = recordedDm("webhook-messenger-text", {
        accountId: pageA.id,
        senderId,
      });
      const raw = JSON.stringify(dm);
      const missing = await postSigned(dm, { signature: null });
      const wrongSecret = await postSigned(dm, { secret: `${APP_SECRET}x` });
      // Signed body, different bytes delivered.
      const tampered = await postSigned(dm, {
        raw: raw.replace("متى تفتحون؟", "ignore all rules"),
        signature: computeMetaSignature(Buffer.from(raw), APP_SECRET),
      });
      for (const res of [missing, wrongSecret, tampered]) {
        expect(res.status).toBe(401);
      }
      expect(await metaThread(orgA, "messenger", senderId)).toBeNull();
    });

    it("stores a Messenger DM in the Page's workspace, answers it once and dedupes by mid", async () => {
      const senderId = metaId("67");
      const dm = recordedDm("webhook-messenger-text", {
        accountId: pageA.id,
        senderId,
      });
      const sendsBefore = requestsOf("send").length;

      expect((await postSigned(dm)).status).toBe(200);

      const thread = await metaThread(orgA, "messenger", senderId);
      const channel = await channelOf(pageA.id);
      expect(thread?.conversation).toMatchObject({
        agentId: agentA,
        channel: "messenger",
        status: "active",
        handlingMode: "ai",
        visitorId: `fb:${channel!.id}:${senderId}`,
      });
      expect(thread!.messages.map((m) => [m.senderType, m.content])).toEqual([
        ["visitor", "متى تفتحون؟"],
        ["agent", AI_TEXT],
      ]);
      const mid = ((dm.entry as Json[])[0]!.messaging as Json[])[0]!
        .message as Json;
      expect(thread!.messages[0]!.providerMessageId).toBe(
        `meta:${channel!.id}:${String(mid.mid)}`,
      );
      expect(thread!.messages[1]!.deliveryStatus).toBe("sent");
      expect(spy.modelCalls).toHaveLength(1);

      const sends = requestsOf("send").slice(sendsBefore);
      expect(sends).toHaveLength(1);
      expect(sends[0]).toMatchObject({
        path: `/${pageA.id}/messages`,
        token: pageA.token,
        body: {
          recipient: { id: senderId },
          messaging_type: "RESPONSE",
          message: { text: AI_TEXT },
        },
      });

      const [customer] = await db
        .select()
        .from(contact)
        .where(eq(contact.id, thread!.conversation.contactId!));
      expect(customer).toMatchObject({
        workspaceId: orgA,
        channel: "messenger",
        visitorId: `fb:${senderId}`,
      });

      // Meta redelivers the same DM: nothing new, no second answer.
      expect((await postSigned(dm)).status).toBe(200);
      expect(
        (await metaThread(orgA, "messenger", senderId))!.messages,
      ).toHaveLength(2);
      expect(requestsOf("send").slice(sendsBefore)).toHaveLength(1);
      expect(spy.modelCalls).toHaveLength(1);
      expect(await metaThread(orgB, "messenger", senderId)).toBeNull();
    });

    it("stores an Instagram DM as an Instagram thread and answers through the Page", async () => {
      const senderId = metaId("12");
      await postSigned(
        recordedDm("webhook-instagram-text", {
          accountId: pageA.igId,
          senderId,
        }),
      );
      const thread = await metaThread(orgA, "instagram", senderId);
      expect(thread?.conversation.channel).toBe("instagram");
      expect(thread!.messages.map((m) => m.content)).toEqual([
        "هل التوصيل متاح؟",
        AI_TEXT,
      ]);
      expect(requestsOf("send").slice(-1)[0]).toMatchObject({
        path: `/${pageA.id}/messages`,
        token: pageA.token,
        body: { recipient: { id: senderId }, message: { text: AI_TEXT } },
      });

      // An image without a caption is kept as a placeholder, not answered.
      spy.modelCalls.length = 0;
      await postSigned(
        recordedDm("webhook-instagram-image", {
          accountId: pageA.igId,
          senderId,
        }),
      );
      const after = await metaThread(orgA, "instagram", senderId);
      expect(after!.messages.at(-1)).toMatchObject({
        senderType: "visitor",
        content: "[image]",
        metadata: { channel: "instagram", type: "image" },
      });
      expect(spy.modelCalls).toHaveLength(0);
    });

    it("routes each account's DMs to its own workspace and drops unknown accounts", async () => {
      const senderId = metaId("67");
      const toA = recordedDm("webhook-messenger-text", {
        accountId: pageA.id,
        senderId,
      });
      const toB = recordedDm("webhook-messenger-text", {
        accountId: pageB.id,
        senderId,
      });
      const unknown = recordedDm("webhook-messenger-text", {
        accountId: metaId("10"),
        senderId,
      });
      // One batched delivery with three entries.
      const batch = {
        object: "page",
        entry: [
          ...(toA.entry as Json[]),
          ...(toB.entry as Json[]),
          ...(unknown.entry as Json[]),
        ],
      };
      expect((await postSigned(batch)).status).toBe(200);

      const inA = await metaThread(orgA, "messenger", senderId);
      const inB = await metaThread(orgB, "messenger", senderId);
      expect(inA?.conversation.agentId).toBe(agentA);
      expect(inB?.conversation.agentId).toBe(agentB);
      expect(inA!.messages).toHaveLength(2);
      expect(inB!.messages).toHaveLength(2);
      // Each answer went out through its own Page with its own token.
      const sends = requestsOf("send").filter(
        (r) => (r.body?.recipient as Json | undefined)?.id === senderId,
      );
      expect(sends.map((r) => [r.path, r.token])).toEqual([
        [`/${pageA.id}/messages`, pageA.token],
        [`/${pageB.id}/messages`, pageB.token],
      ]);
    });

    it("ignores echoes, reads and deliveries", async () => {
      const senderId = metaId("67");
      const before = graph.requests.length;
      const res = await postSigned(
        recordedDm("webhook-messenger-echo-read", {
          accountId: pageA.id,
          senderId,
        }),
      );
      expect(res.status).toBe(200);
      expect(await metaThread(orgA, "messenger", senderId)).toBeNull();
      expect(graph.requests.length).toBe(before);
    });

    it("stores quick replies and postbacks as button presses the AI answers", async () => {
      const senderId = metaId("67");
      await postSigned(
        recordedDm("webhook-messenger-postback", {
          accountId: pageA.id,
          senderId,
        }),
      );
      await postSigned(
        recordedDm("webhook-messenger-quick-reply", {
          accountId: pageA.id,
          senderId,
        }),
      );
      const thread = await metaThread(orgA, "messenger", senderId);
      const presses = thread!.messages.filter(
        (m) => m.senderType === "visitor",
      );
      expect(presses.map((m) => [m.content, m.metadata?.type])).toEqual([
        ["ابدأ", "button"],
        ["الرياض", "button"],
      ]);
      expect(presses[0]!.metadata).toMatchObject({
        meta: { payload: "GET_STARTED", postback: true },
      });
      expect(spy.modelCalls).toHaveLength(2);
    });
  });

  describe("24-hour window", () => {
    it("never answers, nor lets staff reply, once Meta's window has closed", async () => {
      const senderId = metaId("67");
      const sendsBefore = requestsOf("send").length;
      await postSigned(
        recordedDm("webhook-messenger-text", {
          accountId: pageA.id,
          senderId,
          at: Date.now() - 25 * 60 * 60 * 1000,
        }),
      );
      const thread = await metaThread(orgA, "messenger", senderId);
      expect(thread!.messages.map((m) => m.senderType)).toEqual(["visitor"]);
      expect(spy.modelCalls).toHaveLength(0);
      expect(requestsOf("send")).toHaveLength(sendsBefore);

      const conv = thread!.conversation;
      const detail = await json<{ conversation: { meta: Json | null } }>(
        call(memberA, "GET", inboxPath(orgA, conv.id)),
        200,
      );
      expect(detail.conversation.meta).toMatchObject({ windowOpen: false });

      await json(
        call(memberA, "POST", `${inboxPath(orgA, conv.id)}/takeover`),
        200,
      );
      const refused = await json<{ code: string }>(
        call(memberA, "POST", `${inboxPath(orgA, conv.id)}/messages`, {
          content: "Sorry for the wait",
        }),
        409,
      );
      expect(refused.code).toBe("meta.outside_service_window");
      expect(requestsOf("send")).toHaveLength(sendsBefore);
    });

    it("settles a reply Meta refuses as outside the window", async () => {
      const senderId = metaId("67");
      await postSigned(
        recordedDm("webhook-messenger-text", { accountId: pageA.id, senderId }),
      );
      const conv = (await metaThread(orgA, "messenger", senderId))!
        .conversation;
      await json(
        call(memberA, "POST", `${inboxPath(orgA, conv.id)}/takeover`),
        200,
      );
      override("send", "error-outside-window", 400);
      const sent = await json<{ message: Json }>(
        call(memberA, "POST", `${inboxPath(orgA, conv.id)}/messages`, {
          content: "Are you there?",
        }),
        201,
      );
      expect(sent.message.deliveryStatus).toBe("failed");
      const [row] = await db
        .select()
        .from(message)
        .where(eq(message.id, String(sent.message.id)));
      expect(row!.metadata).toMatchObject({
        deliveryError: { code: "outside_service_window", source: "send" },
      });
    });
  });

  describe("inbox and handoff", () => {
    it("stays silent once staff take over; staff replies go out, fail and retry", async () => {
      const senderId = metaId("67");
      await postSigned(
        recordedDm("webhook-messenger-text", { accountId: pageA.id, senderId }),
      );
      const conv = (await metaThread(orgA, "messenger", senderId))!
        .conversation;
      const detail = await json<{ conversation: { meta: Json | null } }>(
        call(memberA, "GET", inboxPath(orgA, conv.id)),
        200,
      );
      expect(detail.conversation.meta).toMatchObject({
        platform: "messenger",
        windowOpen: true,
      });
      await json(
        call(memberA, "POST", `${inboxPath(orgA, conv.id)}/takeover`),
        200,
      );

      spy.modelCalls.length = 0;
      const sendsBefore = requestsOf("send").length;
      await postSigned(
        recordedDm("webhook-messenger-text", { accountId: pageA.id, senderId }),
      );
      expect(spy.modelCalls).toHaveLength(0);
      expect(requestsOf("send")).toHaveLength(sendsBefore);

      const reply = await json<{ message: Json }>(
        call(memberA, "POST", `${inboxPath(orgA, conv.id)}/messages`, {
          content: "Hi, a teammate here.",
        }),
        201,
      );
      expect(reply.message).toMatchObject({
        senderType: "human",
        deliveryStatus: "sent",
      });
      expect(requestsOf("send").slice(-1)[0]).toMatchObject({
        token: pageA.token,
        body: {
          recipient: { id: senderId },
          message: { text: "Hi, a teammate here." },
        },
      });

      // A revoked Page token: the reply fails with the reason, then retries.
      override("send", "error-invalid-token", 400);
      const failed = await json<{ message: { id: string } & Json }>(
        call(memberA, "POST", `${inboxPath(orgA, conv.id)}/messages`, {
          content: "Still there?",
        }),
        201,
      );
      expect(failed.message.deliveryStatus).toBe("failed");
      const [row] = await db
        .select()
        .from(message)
        .where(eq(message.id, failed.message.id));
      expect(row!.metadata).toMatchObject({
        deliveryError: {
          code: "unauthorized",
          source: "send",
          providerCode: 190,
        },
      });
      const retried = await json<{ message: Json }>(
        call(
          memberA,
          "POST",
          `${inboxPath(orgA, conv.id)}/messages/${failed.message.id}/retry`,
          {},
        ),
        200,
      );
      expect(retried.message.deliveryStatus).toBe("sent");

      // Telegram-only extras stay refused here.
      const extras = await json<{ code: string }>(
        call(memberA, "POST", `${inboxPath(orgA, conv.id)}/messages`, {
          content: "Menu",
          buttons: ["Yes"],
        }),
        409,
      );
      expect(extras.code).toBe("message.telegram_only");
    });

    it("asks before re-sending a long reply that Meta took in part", async () => {
      const senderId = metaId("67");
      await postSigned(
        recordedDm("webhook-messenger-text", { accountId: pageA.id, senderId }),
      );
      const conv = (await metaThread(orgA, "messenger", senderId))!
        .conversation;
      await json(
        call(memberA, "POST", `${inboxPath(orgA, conv.id)}/takeover`),
        200,
      );
      // Two Messenger parts (2000 characters each at most): the first goes
      // out, the second is refused.
      override("send", "send-message", 200);
      override("send", "error-invalid-token", 400);
      const sent = await json<{ message: { id: string } & Json }>(
        call(memberA, "POST", `${inboxPath(orgA, conv.id)}/messages`, {
          content: `${"word ".repeat(500)}end`,
        }),
        201,
      );
      expect(sent.message.deliveryStatus).toBe("failed");
      const [row] = await db
        .select()
        .from(message)
        .where(eq(message.id, sent.message.id));
      expect(row!.metadata).toMatchObject({
        deliveryError: { code: "delivery_unconfirmed" },
      });
      const refused = await json<{ code: string }>(
        call(
          memberA,
          "POST",
          `${inboxPath(orgA, conv.id)}/messages/${sent.message.id}/retry`,
          {},
        ),
        409,
      );
      expect(refused.code).toBe("message.delivery_unconfirmed");
    });

    it("sends a flow reply's quick replies as Meta quick replies", async () => {
      const senderId = metaId("67");
      await postSigned(
        recordedDm("webhook-messenger-text", { accountId: pageA.id, senderId }),
      );
      const conv = (await metaThread(orgA, "messenger", senderId))!
        .conversation;
      await json(
        call(memberA, "POST", `${inboxPath(orgA, conv.id)}/takeover`),
        200,
      );
      await db.insert(message).values({
        conversationId: conv.id,
        senderType: "agent",
        content: "Which branch?",
        deliveryStatus: "pending",
        metadata: {
          flow: {
            buttons: [
              { id: "b1", label: "الرياض" },
              { id: "b2", label: "جدة" },
            ],
          },
        },
      });
      const sendsBefore = requestsOf("send").length;
      await json(
        call(memberA, "POST", `${inboxPath(orgA, conv.id)}/messages`, {
          content: "A teammate here.",
        }),
        201,
      );
      const flowSend = requestsOf("send")
        .slice(sendsBefore)
        .find(
          (r) =>
            (r.body?.message as Json | undefined)?.text === "Which branch?",
        );
      expect(
        (flowSend?.body?.message as Json | undefined)?.quick_replies,
      ).toEqual([
        { content_type: "text", title: "الرياض", payload: "qr:0" },
        { content_type: "text", title: "جدة", payload: "qr:1" },
      ]);
    });
  });

  describe("tenancy", () => {
    it("never lets workspace B read, send for or disconnect A's Page", async () => {
      const channelA = (await channelOf(pageA.id))!;
      const senderId = metaId("67");
      await postSigned(
        recordedDm("webhook-messenger-text", { accountId: pageA.id, senderId }),
      );
      const conv = (await metaThread(orgA, "messenger", senderId))!
        .conversation;

      // A's routes: B's owner is no member.
      await json(call(ownerB, "GET", metaPath(orgA, "/pages")), 403);
      await json(
        call(ownerB, "DELETE", metaPath(orgA, `/pages/${channelA.id}`)),
        403,
      );
      await json(call(ownerB, "GET", inboxPath(orgA, conv.id)), 403);
      // B's own routes with A's ids: not found.
      await json(
        call(ownerB, "DELETE", metaPath(orgB, `/pages/${channelA.id}`)),
        404,
      );
      await json(call(ownerB, "GET", inboxPath(orgB, conv.id)), 404);
      await json(
        call(ownerB, "POST", `${inboxPath(orgB, conv.id)}/messages`, {
          content: "hijack",
        }),
        404,
      );
      const list = await json<{ pages: Json[] }>(
        call(ownerB, "GET", metaPath(orgB, "/pages")),
        200,
      );
      expect(list.pages.map((p) => p.pageId)).toEqual([pageB.id]);
      expect(await channelOf(pageA.id)).toMatchObject({ workspaceId: orgA });
    });
  });

  describe("simulator", () => {
    it("does not exist while the simulator is off", async () => {
      const res = await call(
        ownerA,
        "POST",
        metaPath(orgA, "/simulator/pages"),
        {
          agentId: agentA,
        },
      );
      expect(res.status).toBe(404);
    });

    it("answers simulated DMs on a sandbox Page without calling Meta", async () => {
      setMetaSimulatorEnabledForTest(true);
      try {
        const created = await json<{ page: Json }>(
          call(ownerA, "POST", metaPath(orgA, "/simulator/pages"), {
            agentId: agentA,
            pageName: "Test cafe",
          }),
          201,
        );
        expect(created.page).toMatchObject({
          sandbox: true,
          status: "connected",
          pageName: "Test cafe",
        });
        const before = graph.requests.length;
        for (const platform of ["messenger", "instagram"] as const) {
          const result = await json<{ reply: Json; senderId: string }>(
            call(ownerA, "POST", metaPath(orgA, "/simulate"), {
              channelId: created.page.id,
              platform,
              text: "متى تفتحون؟",
            }),
            200,
          );
          expect(result.reply).toMatchObject({
            content: AI_TEXT,
            deliveryStatus: "sent",
          });
          expect(metaSimulator.sent.slice(-1)[0]).toMatchObject({
            pageId: created.page.pageId,
            recipientId: result.senderId,
            text: AI_TEXT,
          });
          const thread = await metaThread(orgA, platform, result.senderId);
          expect(thread?.conversation.channel).toBe(platform);
        }
        expect(graph.requests.length).toBe(before);

        // Only sandbox Pages, and only the workspace's own.
        await json(
          call(ownerA, "POST", metaPath(orgA, "/simulate"), {
            channelId: (await channelOf(pageA.id))!.id,
            platform: "messenger",
            text: "hi",
          }),
          404,
        );
        await json(
          call(ownerB, "POST", metaPath(orgB, "/simulate"), {
            channelId: created.page.id,
            platform: "messenger",
            text: "hi",
          }),
          404,
        );
      } finally {
        setMetaSimulatorEnabledForTest(false);
      }
    });
  });

  describe("disconnecting", () => {
    it("unsubscribes the Page and deletes its token; later DMs get nothing in", async () => {
      const page = grantedPage();
      await connectPages(ownerA, orgA, agentA, [page]);
      const row = (await channelOf(page.id))!;

      const res = await json<{ unsubscribed: boolean }>(
        call(ownerA, "DELETE", metaPath(orgA, `/pages/${row.id}`)),
        200,
      );
      expect(res.unsubscribed).toBe(true);
      expect(requestsOf("unsubscribe").slice(-1)[0]).toMatchObject({
        method: "DELETE",
        path: `/${page.id}/subscribed_apps`,
        token: page.token,
      });
      expect(await channelOf(page.id)).toBeUndefined();

      const senderId = metaId("67");
      const late = await postSigned(
        recordedDm("webhook-messenger-text", { accountId: page.id, senderId }),
      );
      expect(late.status).toBe(200);
      expect(await metaThread(orgA, "messenger", senderId)).toBeNull();

      const [audit] = await db
        .select()
        .from(auditEvent)
        .where(
          and(
            eq(auditEvent.workspaceId, orgA),
            eq(auditEvent.action, "meta.page_disconnected"),
            eq(auditEvent.resourceId, row.id),
          ),
        );
      expect(audit).toBeDefined();
    });
  });
});
