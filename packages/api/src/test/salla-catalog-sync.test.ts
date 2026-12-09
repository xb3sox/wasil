import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { auth } from "@workspace/auth/server";
import { and, desc, eq, inArray } from "@workspace/db";
import {
  agent,
  auditEvent,
  dataSource,
  documentChunk,
  ingestionJob,
  organization,
  sallaStoreEvent,
  user,
  workspaceSecret,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import type { SafeHttpDeps } from "../modules/core/safe-http";

/**
 * Salla catalog sync and store webhooks (#99) against the real database and
 * the real worker code. Salla is a fake server behind the safe HTTP client:
 * each access token sees its own store, and every request is recorded.
 */
const { WEBHOOK_SECRET, salla, premium } = vi.hoisted(() => {
  process.env.SALLA_CLIENT_ID = "salla-client-test";
  process.env.SALLA_CLIENT_SECRET = "salla-client-secret-for-tests";
  process.env.SALLA_WEBHOOK_SECRET = "salla-webhook-secret-for-tests";
  return {
    WEBHOOK_SECRET: "salla-webhook-secret-for-tests",
    salla: {
      requests: [] as { url: string; authorization: string }[],
      /** Every request answers this status instead of the store. */
      failWith: 0,
      /** What the next OAuth install connects: its token and merchant. */
      install: { accessToken: "", merchantId: "" },
    },
    premium: new Set<string>(),
  };
});

const STORES: Record<string, { info: unknown; products: unknown[] }> = {
  "access-a": {
    info: {
      name: "Ward",
      domain: "https://ward.example",
      description: "Fresh flowers, same-day delivery in Riyadh.",
      social: { whatsapp: "+966500000001" },
    },
    products: [
      {
        id: 1,
        name: "Rose box",
        status: "sale",
        is_available: true,
        url: "https://ward.example/rose-box/p1",
        description: "<p>Twelve red roses in a gift box.</p>",
        price: { amount: 120, currency: "SAR" },
        sale_price: { amount: 0, currency: "SAR" },
      },
      {
        id: 2,
        name: "Tulip vase",
        status: "out",
        is_available: false,
        url: "https://ward.example/tulip-vase/p2",
        description: "Glass vase with ten tulips.",
        price: { amount: 90, currency: "SAR" },
      },
      {
        id: 3,
        name: "Secret staff bouquet",
        status: "hidden",
        description: "Never shown to customers.",
        price: { amount: 10, currency: "SAR" },
      },
    ],
  },
  "access-b": {
    info: { name: "Oud", domain: "https://oud.example" },
    products: [
      {
        id: 9,
        name: "Cambodi oud oil",
        status: "sale",
        url: "https://oud.example/p9",
        price: { amount: 450, currency: "SAR" },
      },
    ],
  },
};

vi.mock("../modules/core/safe-http", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../modules/core/safe-http")>();
  return {
    ...actual,
    safeHttpRequest: async (
      input: { url: string; headers?: Record<string, string> },
      _deps?: SafeHttpDeps,
    ) => {
      const url = new URL(input.url);
      const authorization = input.headers?.authorization ?? "";
      salla.requests.push({ url: input.url, authorization });
      const store = STORES[authorization.replace(/^Bearer /, "")];
      const answer = (status: number, body: unknown) => ({
        url: input.url,
        status,
        headers: { "content-type": "application/json" },
        bodyBuffer: Buffer.from(JSON.stringify(body)),
        pinnedAddress: "104.18.20.10",
      });
      if (url.host === "accounts.salla.sa") {
        if (url.pathname === "/oauth2/token") {
          return answer(200, {
            access_token: salla.install.accessToken,
            refresh_token: `refresh-${salla.install.accessToken}`,
            expires_in: 14 * 24 * 3600,
          });
        }
        if (url.pathname === "/oauth2/user/info") {
          return answer(200, {
            data: { merchant: { id: Number(salla.install.merchantId) } },
          });
        }
        return answer(404, {});
      }
      if (url.host !== "api.salla.dev") return answer(404, {});
      if (salla.failWith) return answer(salla.failWith, { success: false });
      if (!store) return answer(401, { success: false });
      if (url.pathname === "/admin/v2/store/info") {
        return answer(200, { status: 200, success: true, data: store.info });
      }
      if (url.pathname === "/admin/v2/products") {
        return answer(200, {
          status: 200,
          success: true,
          data: store.products,
          pagination: {
            count: store.products.length,
            total: store.products.length,
            perPage: 30,
            currentPage: 1,
            totalPages: 1,
            links: [],
          },
        });
      }
      return answer(404, {});
    },
  };
});

vi.mock("@workspace/billing/server", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@workspace/billing/server")>();
  return {
    ...actual,
    getCustomersWithPurchasesByReferenceId: async (workspaceId: string) =>
      premium.has(workspaceId)
        ? [{ entitlements: [{ id: "premium", active: true }] }]
        : [],
  };
});

const { appRouter } = await import("../index");
const { encryptWorkspaceSecret } =
  await import("../modules/tools/secrets-vault");
const service = await import("../modules/integrations/salla/service");
const { enqueueDueSourceResyncs, nextSyncAt } =
  await import("../modules/knowledge/schedule");
const { publicFailureReason } =
  await import("../modules/knowledge/failure-reason");
const { drainIngestionJobs } = await import("./knowledge-worker");

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const MERCHANT_A = `8${Date.now()}`;
const MERCHANT_B = `7${Date.now()}`;
const DAY_MS = 24 * 3600 * 1000;
const userIds: string[] = [];
const orgIds: string[] = [];

interface Actor {
  id: string;
  cookie: string;
}

async function signIn(label: string): Promise<Actor> {
  const email = `salla-sync-${label}-${RUN_ID}@example.com`;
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

const call = (
  actor: Actor,
  path: string,
  init: { method?: string; body?: unknown } = {},
) =>
  appRouter.request(`${ORIGIN}${path}`, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers: {
      cookie: actor.cookie,
      origin: ORIGIN,
      "content-type": "application/json",
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

async function createWorkspace(owner: Actor, label: string) {
  const res = await call(owner, "/api/auth/organization/create", {
    body: { name: `Salla ${label}`, slug: `salla-sync-${label}-${RUN_ID}` },
  });
  const { id } = (await res.json()) as { id: string };
  orgIds.push(id);
  const [row] = await db
    .insert(agent)
    .values({ workspaceId: id, name: `Agent ${label}`, slug: `a-${label}` })
    .returning({ id: agent.id });
  return { orgId: id, agentId: row!.id };
}

async function seedConnection(
  workspaceId: string,
  merchantId: string,
  accessToken: string,
) {
  const values: [string, string][] = [
    [service.SALLA_ACCESS_TOKEN_SECRET, accessToken],
    [service.SALLA_REFRESH_TOKEN_SECRET, `refresh-${accessToken}`],
    [service.SALLA_TOKEN_EXPIRES_AT_SECRET, String(Date.now() + 7 * DAY_MS)],
    [service.SALLA_MERCHANT_ID_SECRET, merchantId],
    [service.sallaMerchantMarker(merchantId), merchantId],
  ];
  await db.insert(workspaceSecret).values(
    values.map(([name, value]) => ({
      workspaceId,
      name,
      encryptedValue: encryptWorkspaceSecret(workspaceId, name, value),
      // Connected an hour ago, so "now" webhooks are after the connection.
      createdAt: new Date(Date.now() - 3600_000),
    })),
  );
}

const postWebhook = (body: unknown, signature?: string) => {
  const raw = JSON.stringify(body);
  return appRouter.request(`${ORIGIN}/api/integrations/salla/webhook`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-salla-security-strategy": "Signature",
      "x-salla-signature":
        signature ??
        createHmac("sha256", WEBHOOK_SECRET).update(raw).digest("hex"),
    },
    body: raw,
  });
};

const orderCreated = (merchant: string, id: number, mobile = 555555555) => ({
  event: "order.created",
  merchant: Number(merchant),
  created_at: new Date().toUTCString(),
  data: {
    id,
    reference_id: id + 1000,
    status: { name: "بإنتظار المراجعة", slug: "under_review" },
    amounts: { total: { amount: 230, currency: "SAR" } },
    customer: {
      first_name: "Sara",
      last_name: "Ali",
      mobile,
      mobile_code: "+966",
      email: "sara@example.com",
    },
    items: [{ name: "Rose box", quantity: 2 }],
  },
});

const cartAbandoned = (
  merchant: string,
  id: number,
  input: { event?: string; at: Date; total: number },
) => ({
  event: input.event ?? "abandoned.cart",
  merchant: Number(merchant),
  created_at: input.at.toISOString(),
  data: {
    id,
    total: { amount: input.total, currency: "SAR" },
    checkout_url: "https://ward.example/checkout/c1",
    customer: { name: "Omar", mobile: "+966501112222", email: null },
    items: [{ quantity: 1 }],
  },
});

const eventsOf = (workspaceId: string) =>
  db
    .select()
    .from(sallaStoreEvent)
    .where(eq(sallaStoreEvent.workspaceId, workspaceId));

const sallaSourcesOf = async (workspaceId: string) =>
  (
    await db
      .select()
      .from(dataSource)
      .where(eq(dataSource.workspaceId, workspaceId))
  ).filter((row) => row.metadata?.integration === "salla");

let ownerA: Actor;
let ownerB: Actor;
let wsA: { orgId: string; agentId: string };
let wsB: { orgId: string; agentId: string };
let sourceA = "";

beforeAll(async () => {
  ownerA = await signIn("owner-a");
  ownerB = await signIn("owner-b");
  wsA = await createWorkspace(ownerA, "a");
  wsB = await createWorkspace(ownerB, "b");
  // A can schedule re-syncs; B's plan re-syncs by hand only.
  premium.add(wsA.orgId);
  await seedConnection(wsB.orgId, MERCHANT_B, "access-b");
}, 60_000);

afterAll(async () => {
  if (orgIds.length) {
    await db.delete(organization).where(inArray(organization.id, orgIds));
  }
  if (userIds.length) {
    await db.delete(user).where(inArray(user.id, userIds));
  }
});

const base = (orgId: string) =>
  `/api/organizations/${orgId}/integrations/salla`;

describe("Salla catalog sync", () => {
  it("refuses to sync a store that is not connected", async () => {
    const res = await call(ownerA, `${base(wsA.orgId)}/sync`, {
      body: { agentId: wsA.agentId },
    });
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ code: "salla.not_connected" });

    const status = await call(ownerA, base(wsA.orgId));
    expect(await status.json()).toMatchObject({
      configured: true,
      connected: false,
      sources: [],
    });
  });

  it("syncs visible products and the store profile into the agent's knowledge", async () => {
    await seedConnection(wsA.orgId, MERCHANT_A, "access-a");
    salla.requests.length = 0;

    const first = await call(ownerA, `${base(wsA.orgId)}/sync`, {
      body: { agentId: wsA.agentId },
    });
    expect(first.status).toBe(202);
    const queued = (await first.json()) as { jobId: string; sourceId: string };
    sourceA = queued.sourceId;
    // A repeated click joins the queued run.
    const again = await call(ownerA, `${base(wsA.orgId)}/sync`, {
      body: { agentId: wsA.agentId },
    });
    expect(await again.json()).toMatchObject({ jobId: queued.jobId });
    // Nothing is read inside the request.
    expect(salla.requests).toEqual([]);

    const outcomes = await drainIngestionJobs(wsA.orgId);
    expect(outcomes).toMatchObject([{ sourceId: sourceA, status: "ready" }]);

    const [source] = await sallaSourcesOf(wsA.orgId);
    expect(source).toMatchObject({
      id: sourceA,
      agentId: wsA.agentId,
      type: "url",
      name: "https://ward.example",
      status: "ready",
      syncSchedule: "daily",
      metadata: expect.objectContaining({
        integration: "salla",
        productsCount: 2,
        pagesCount: 3,
      }),
    });
    expect(source?.lastSyncedAt).toBeInstanceOf(Date);
    expect(source?.totalChunks).toBeGreaterThan(0);

    const text = (
      await db
        .select({ content: documentChunk.content })
        .from(documentChunk)
        .where(eq(documentChunk.sourceId, sourceA))
    )
      .map((row) => row.content)
      .join("\n");
    expect(text).toContain("Rose box");
    expect(text).toContain("Price: 120 SAR");
    expect(text).toContain("Tulip vase");
    expect(text).toContain("same-day delivery");
    expect(text).not.toContain("Secret staff bouquet");

    // Only A's token, only Salla's API host.
    expect(salla.requests.length).toBeGreaterThan(0);
    for (const request of salla.requests) {
      expect(request.authorization).toBe("Bearer access-a");
      expect(new URL(request.url).host).toBe("api.salla.dev");
    }

    const status = (await (await call(ownerA, base(wsA.orgId))).json()) as {
      connected: boolean;
      sources: Record<string, unknown>[];
    };
    expect(status.connected).toBe(true);
    expect(status.sources).toEqual([
      expect.objectContaining({
        id: sourceA,
        agentId: wsA.agentId,
        agentName: "Agent a",
        status: "ready",
        productsCount: 2,
        isSyncing: false,
        syncSchedule: "daily",
      }),
    ]);
  });

  it("is read again on schedule and from the knowledge page's re-sync", async () => {
    const [source] = await sallaSourcesOf(wsA.orgId);
    expect(nextSyncAt(source!)).not.toBeNull();

    const tick = await enqueueDueSourceResyncs({
      workspaceId: wsA.orgId,
      now: new Date(Date.now() + DAY_MS + 60_000),
      isWorkspaceAllowed: async () => true,
    });
    expect(tick.enqueued).toBe(1);
    expect(await drainIngestionJobs(wsA.orgId)).toMatchObject([
      { sourceId: sourceA, status: "ready" },
    ]);

    const resync = await call(
      ownerA,
      `/api/organizations/${wsA.orgId}/agents/${wsA.agentId}/sources/${sourceA}/resync`,
      { body: {} },
    );
    expect(resync.status).toBe(202);
    expect(await drainIngestionJobs(wsA.orgId)).toMatchObject([
      { sourceId: sourceA, status: "ready" },
    ]);
  });

  it("fails without retries when Salla no longer accepts the token", async () => {
    salla.failWith = 401;
    try {
      const res = await call(ownerA, `${base(wsA.orgId)}/sync`, {
        body: { agentId: wsA.agentId },
      });
      const { jobId } = (await res.json()) as { jobId: string };
      await drainIngestionJobs(wsA.orgId);

      const [job] = await db
        .select()
        .from(ingestionJob)
        .where(eq(ingestionJob.id, jobId));
      expect(job).toMatchObject({ status: "failed", attempts: 1 });
      expect(publicFailureReason(job?.errorMessage)).toBe(
        "Salla store is not connected",
      );
      // The agent keeps answering from the last good reading.
      const [source] = await sallaSourcesOf(wsA.orgId);
      expect(source).toMatchObject({ status: "ready" });
    } finally {
      salla.failWith = 0;
    }
  });

  it("never syncs into another workspace's agent, nor lets B read or sync A's store", async () => {
    const intoB = await call(ownerA, `${base(wsA.orgId)}/sync`, {
      body: { agentId: wsB.agentId },
    });
    expect(intoB.status).toBe(404);
    expect(await sallaSourcesOf(wsB.orgId)).toEqual([]);

    expect((await call(ownerB, base(wsA.orgId))).status).toBe(403);
    expect((await call(ownerB, `${base(wsA.orgId)}/events`)).status).toBe(403);
    expect(
      (
        await call(ownerB, `${base(wsA.orgId)}/sync`, {
          body: { agentId: wsA.agentId },
        })
      ).status,
    ).toBe(403);

    // B syncs its own store with its own token.
    salla.requests.length = 0;
    const own = await call(ownerB, `${base(wsB.orgId)}/sync`, {
      body: { agentId: wsB.agentId },
    });
    expect(own.status).toBe(202);
    await drainIngestionJobs(wsB.orgId);
    for (const request of salla.requests) {
      expect(request.authorization).toBe("Bearer access-b");
    }
    const [sourceB] = await sallaSourcesOf(wsB.orgId);
    // B's plan has no scheduled re-sync, so its store is re-read by hand.
    expect(sourceB).toMatchObject({ status: "ready", syncSchedule: "manual" });
  });
});

describe("Salla store webhooks", () => {
  it("rejects a delivery with a bad signature and stores nothing", async () => {
    const res = await postWebhook(
      orderCreated(MERCHANT_A, 501),
      "0".repeat(64),
    );
    expect(res.status).toBe(401);
    expect(await eventsOf(wsA.orgId)).toEqual([]);
  });

  it("stores a new order once for the store's workspace only", async () => {
    const delivery = orderCreated(MERCHANT_A, 501);
    expect((await postWebhook(delivery)).status).toBe(200);
    // Salla retries the same delivery.
    expect((await postWebhook(delivery)).status).toBe(200);

    const rows = await eventsOf(wsA.orgId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      type: "order_created",
      merchantId: MERCHANT_A,
      resourceId: "501",
      reference: "1501",
      status: "under_review",
      total: 230,
      currency: "SAR",
      itemCount: 2,
      customerName: "Sara Ali",
      customerPhone: "966555555555",
      customerEmail: "sara@example.com",
    });
    expect(await eventsOf(wsB.orgId)).toEqual([]);
  });

  it("keeps one row per abandoned cart, updated only by newer deliveries", async () => {
    const at = new Date(Date.now() - 60_000);
    await postWebhook(cartAbandoned(MERCHANT_A, 77, { at, total: 100 }));
    await postWebhook(
      cartAbandoned(MERCHANT_A, 77, {
        event: "abandoned.cart.update",
        at: new Date(at.getTime() + 30_000),
        total: 150,
      }),
    );
    // A late retry of the first delivery does not undo the update.
    await postWebhook(cartAbandoned(MERCHANT_A, 77, { at, total: 100 }));

    const carts = (await eventsOf(wsA.orgId)).filter(
      (row) => row.type === "cart_abandoned",
    );
    expect(carts).toHaveLength(1);
    expect(carts[0]).toMatchObject({
      resourceId: "77",
      total: 150,
      checkoutUrl: "https://ward.example/checkout/c1",
      customerPhone: "966501112222",
    });
  });

  it("ignores events of a store no workspace has connected", async () => {
    const res = await postWebhook(orderCreated("123", 999));
    expect(res.status).toBe(200);
    const stray = await db
      .select()
      .from(sallaStoreEvent)
      .where(eq(sallaStoreEvent.merchantId, "123"));
    expect(stray).toEqual([]);
  });

  it("lists each workspace's own events only", async () => {
    await postWebhook(orderCreated(MERCHANT_B, 601, 511111111));

    const listA = (await (
      await call(ownerA, `${base(wsA.orgId)}/events`)
    ).json()) as { events: { resourceId: string }[] };
    const listB = (await (
      await call(ownerB, `${base(wsB.orgId)}/events`)
    ).json()) as { events: { resourceId: string }[] };
    expect(listA.events.map((e) => e.resourceId).sort()).toEqual(["501", "77"]);
    expect(listB.events.map((e) => e.resourceId)).toEqual(["601"]);

    const carts = (await (
      await call(ownerA, `${base(wsA.orgId)}/events?type=cart_abandoned`)
    ).json()) as { events: { resourceId: string }[] };
    expect(carts.events.map((e) => e.resourceId)).toEqual(["77"]);
  });
});

describe("Salla uninstall and disconnect", () => {
  it("app.uninstalled removes the tokens, the synced catalog and the stored events", async () => {
    const res = await postWebhook({
      event: "app.uninstalled",
      merchant: Number(MERCHANT_A),
      created_at: new Date().toISOString(),
    });
    expect(res.status).toBe(200);

    const secrets = await db
      .select({ name: workspaceSecret.name })
      .from(workspaceSecret)
      .where(eq(workspaceSecret.workspaceId, wsA.orgId));
    expect(secrets).toEqual([]);
    expect(await sallaSourcesOf(wsA.orgId)).toEqual([]);
    expect(
      await db
        .select({ id: documentChunk.id })
        .from(documentChunk)
        .where(eq(documentChunk.sourceId, sourceA)),
    ).toEqual([]);
    expect(await eventsOf(wsA.orgId)).toEqual([]);

    const [entry] = await db
      .select()
      .from(auditEvent)
      .where(
        and(
          eq(auditEvent.workspaceId, wsA.orgId),
          eq(auditEvent.action, "integration.salla_uninstalled"),
        ),
      )
      .orderBy(desc(auditEvent.createdAt));
    expect(entry?.diff).toMatchObject({ sources: 1, events: 2 });

    // B's store is untouched.
    expect(await sallaSourcesOf(wsB.orgId)).toHaveLength(1);
    expect(await eventsOf(wsB.orgId)).toHaveLength(1);
  });

  it("disconnect removes the workspace's synced catalog and events too", async () => {
    const res = await call(ownerB, base(wsB.orgId), { method: "DELETE" });
    expect(res.status).toBe(200);
    expect(await sallaSourcesOf(wsB.orgId)).toEqual([]);
    expect(await eventsOf(wsB.orgId)).toEqual([]);
    const status = await (await call(ownerB, base(wsB.orgId))).json();
    expect(status).toMatchObject({ connected: false, sources: [] });
  });
});

describe("reconnecting Salla", () => {
  const connect = (owner: Actor, workspaceId: string) =>
    call(
      owner,
      `/api/integrations/salla/callback?code=code-${RUN_ID}&state=${encodeURIComponent(
        service.createSallaState(
          { workspaceId, userId: owner.id },
          "salla-client-secret-for-tests",
        ),
      )}`,
    );

  it("keeps the store's data on a reconnect, and drops it for another store", async () => {
    const ws = await createWorkspace(ownerA, "c");
    premium.add(ws.orgId);
    const oldMerchant = `6${Date.now()}`;
    const newMerchant = `5${Date.now()}`;
    await seedConnection(ws.orgId, oldMerchant, "access-a");
    const sync = await call(ownerA, `${base(ws.orgId)}/sync`, {
      body: { agentId: ws.agentId },
    });
    expect(sync.status).toBe(202);
    await drainIngestionJobs(ws.orgId);
    expect((await postWebhook(orderCreated(oldMerchant, 901))).status).toBe(
      200,
    );
    expect(await sallaSourcesOf(ws.orgId)).toHaveLength(1);
    expect(await eventsOf(ws.orgId)).toHaveLength(1);

    // The same store again (e.g. after a token problem): nothing is lost.
    salla.install = { accessToken: "access-a", merchantId: oldMerchant };
    const again = await connect(ownerA, ws.orgId);
    expect(again.status).toBe(302);
    expect(await sallaSourcesOf(ws.orgId)).toHaveLength(1);
    expect(await eventsOf(ws.orgId)).toHaveLength(1);

    // Another store: the old one's products and customers go with it.
    salla.install = { accessToken: "access-b", merchantId: newMerchant };
    const other = await connect(ownerA, ws.orgId);
    expect(other.status).toBe(302);
    expect(other.headers.get("location")).toBe(
      `http://localhost:3000/dashboard/salla-sync-c-${RUN_ID}/settings/integrations?salla=connected`,
    );
    expect(await sallaSourcesOf(ws.orgId)).toEqual([]);
    expect(await eventsOf(ws.orgId)).toEqual([]);
    const names = (
      await db
        .select({ name: workspaceSecret.name })
        .from(workspaceSecret)
        .where(eq(workspaceSecret.workspaceId, ws.orgId))
    ).map((row) => row.name);
    expect(names).toContain(service.sallaMerchantMarker(newMerchant));
    expect(names).not.toContain(service.sallaMerchantMarker(oldMerchant));
    const [audit] = await db
      .select({ diff: auditEvent.diff })
      .from(auditEvent)
      .where(
        and(
          eq(auditEvent.workspaceId, ws.orgId),
          eq(auditEvent.action, "integration.salla_connected"),
          eq(auditEvent.resourceId, newMerchant),
        ),
      );
    expect(audit?.diff).toEqual({
      merchantId: newMerchant,
      replaced: { sources: 1, events: 1 },
    });
  });
});
