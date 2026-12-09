/**
 * Issue #577: a Shopify shop is connected to at most one workspace. The
 * newest authorization takes over: connecting a shop disconnects every other
 * workspace holding it (with a `connected_elsewhere` audit event in that
 * workspace), a unique index keeps it that way, and order events go to the
 * one owner in a transaction that holds its connection row, so an event that
 * arrives during a disconnect stores nothing.
 */
import { Hono } from "hono";
import { createHmac } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";

import { and, eq, inArray, like } from "@workspace/db";
import {
  agent,
  auditEvent,
  channelConnection,
  organization,
  shopifyConnection,
  user,
  whatsappEventSend,
  whatsappEventTemplate,
  whatsappTemplate,
  workspaceSecret,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { generateId } from "@workspace/shared/utils";

import {
  connectShopifyShop,
  removeShopifyConnection,
} from "../modules/integrations/shopify/connection";
import ordersCreate from "../modules/integrations/shopify/fixtures/orders-create.json";
import {
  createShopifyWebhookRouter,
  dbShopifyCredentialStore,
} from "../modules/integrations/shopify/webhooks";
import { encryptWorkspaceSecret } from "../modules/tools/secrets-vault";
import { onError } from "../utils/on-error";

const RUN_ID = crypto.randomUUID().slice(0, 8);
const APP_SECRET = `i577-shopify-secret-${RUN_ID}`;
const OWNER_SECRET = "MY_API_KEY";
const orgIds: string[] = [];
const userIds: string[] = [];

const webhookApp = new Hono<{ Variables: { locale: string } }>()
  .route(
    "/webhooks",
    createShopifyWebhookRouter({
      getClientSecret: () => APP_SECRET,
      store: dbShopifyCredentialStore,
    }),
  )
  .onError(onError);

interface Workspace {
  id: string;
  userId: string;
}

let seq = 0;
const nextSeq = () => (seq += 1);
const shopOf = (label: string) => `i577-${label}-${RUN_ID}.myshopify.com`;

/**
 * A workspace whose owner mapped new orders to an approved template, so an
 * order event leaves a send-log row there, plus an owner secret of its own.
 */
async function workspace(label: string): Promise<Workspace> {
  const id = generateId();
  const userId = generateId();
  await db.insert(user).values({
    id: userId,
    name: label,
    email: `i577-${label}-${RUN_ID}@example.com`,
    emailVerified: true,
  });
  userIds.push(userId);
  await db.insert(organization).values({
    id,
    name: `I577 ${label}`,
    slug: `i577-${label}-${RUN_ID}`,
    createdAt: new Date(),
  });
  orgIds.push(id);
  const [created] = await db
    .insert(agent)
    .values({ workspaceId: id, name: label, slug: "i577", status: "active" })
    .returning({ id: agent.id });
  const [connection] = await db
    .insert(channelConnection)
    .values({
      workspaceId: id,
      agentId: created!.id,
      phoneNumberId: `i577-${label}-${RUN_ID}`,
      status: "connected",
      sandbox: true,
    })
    .returning({ id: channelConnection.id });
  const [template] = await db
    .insert(whatsappTemplate)
    .values({
      workspaceId: id,
      connectionId: connection!.id,
      name: "order_notice",
      languageCode: "en",
      category: "utility",
      status: "approved",
      bodyText: "Order {{1}}",
      variableCount: 1,
    })
    .returning({ id: whatsappTemplate.id });
  await db.insert(whatsappEventTemplate).values({
    workspaceId: id,
    connectionId: connection!.id,
    event: "order_created",
    templateId: template!.id,
    variables: ["order_number"],
  });
  await db.insert(workspaceSecret).values({
    workspaceId: id,
    name: OWNER_SECRET,
    encryptedValue: encryptWorkspaceSecret(id, OWNER_SECRET, "owner-value"),
  });
  return { id, userId };
}

function connect(ws: Workspace, shop: string) {
  return connectShopifyShop({
    workspaceId: ws.id,
    userId: ws.userId,
    shop,
    accessToken: `shpat_${ws.id}`,
  });
}

function postWebhook(topic: string, shop: string, payload: unknown) {
  const body = JSON.stringify(payload);
  return webhookApp.request("/webhooks", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-shopify-topic": topic,
      "x-shopify-shop-domain": shop,
      "x-shopify-hmac-sha256": createHmac("sha256", APP_SECRET)
        .update(body, "utf8")
        .digest("base64"),
    },
    body,
  });
}

/** A distinct new order of the fixture's buyer (no thread: `no_opt_in`). */
function newOrder() {
  const id = 5_770_000_000_000 + nextSeq();
  return { ...ordersCreate, id, name: `#${id}` };
}

const orderKey = (shop: string, id: number) =>
  `shopify:${shop}:orders/create:${id}`;

/** The send-log keys a workspace holds for the shop's orders. */
async function sendsOf(workspaceId: string, shop: string): Promise<string[]> {
  const rows = await db
    .select({ eventKey: whatsappEventSend.eventKey })
    .from(whatsappEventSend)
    .where(
      and(
        eq(whatsappEventSend.workspaceId, workspaceId),
        like(whatsappEventSend.eventKey, `shopify:${shop}:%`),
      ),
    )
    .orderBy(whatsappEventSend.createdAt);
  return rows.map((row) => row.eventKey);
}

async function secretNames(workspaceId: string): Promise<string[]> {
  const rows = await db
    .select({ name: workspaceSecret.name })
    .from(workspaceSecret)
    .where(eq(workspaceSecret.workspaceId, workspaceId));
  return rows.map((row) => row.name).sort();
}

async function ownersOf(shop: string): Promise<string[]> {
  const rows = await db
    .select({ workspaceId: shopifyConnection.workspaceId })
    .from(shopifyConnection)
    .where(eq(shopifyConnection.shop, shop));
  return rows.map((row) => row.workspaceId);
}

async function auditOf(workspaceId: string, action: string) {
  return db
    .select({
      actorType: auditEvent.actorType,
      actorId: auditEvent.actorId,
      resourceId: auditEvent.resourceId,
      ipAddress: auditEvent.ipAddress,
      userAgent: auditEvent.userAgent,
      diff: auditEvent.diff,
    })
    .from(auditEvent)
    .where(
      and(
        eq(auditEvent.workspaceId, workspaceId),
        eq(auditEvent.action, action),
      ),
    )
    .orderBy(auditEvent.sequenceNumber);
}

const CONNECTED_SECRETS = [
  "integration:shopify:access_token",
  "integration:shopify:shop_domain",
  OWNER_SECRET,
].sort();

/** A promise and the function that settles it. */
function gate(): { open: () => void; opened: Promise<void> } {
  const settlers: (() => void)[] = [];
  const opened = new Promise<void>((resolve) => {
    settlers.push(resolve);
  });
  return { open: () => settlers.forEach((settle) => settle()), opened };
}

/** Whether `promise` is still pending after `ms`. */
async function isPending(promise: Promise<unknown>, ms = 300) {
  const pending = Symbol("pending");
  const winner = await Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve(pending), ms)),
  ]);
  return winner === pending;
}

afterAll(async () => {
  if (orgIds.length) {
    await db.delete(organization).where(inArray(organization.id, orgIds));
  }
  if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
});

describe("Issue #577: one workspace per Shopify shop", () => {
  it("the newest authorization takes over: B connecting A's shop disconnects A, with an audit event in A", async () => {
    const a = await workspace("take-a");
    const b = await workspace("take-b");
    const shop = shopOf("take");

    await expect(connect(a, shop)).resolves.toEqual({ disconnected: 0 });
    const first = newOrder();
    expect((await postWebhook("orders/create", shop, first)).status).toBe(200);
    expect(await sendsOf(a.id, shop)).toEqual([orderKey(shop, first.id)]);

    await expect(connect(b, shop)).resolves.toEqual({ disconnected: 1 });

    // A lost the connection; its own secret is untouched.
    expect(await secretNames(a.id)).toEqual([OWNER_SECRET]);
    expect(await secretNames(b.id)).toEqual(CONNECTED_SECRETS);
    expect(await ownersOf(shop)).toEqual([b.id]);
    expect(await auditOf(a.id, "integration.shopify_disconnected")).toEqual([
      {
        actorType: "system",
        actorId: null,
        resourceId: shop,
        ipAddress: null,
        userAgent: null,
        diff: { shop, reason: "connected_elsewhere" },
      },
    ]);
    expect(await auditOf(b.id, "integration.shopify_connected")).toHaveLength(
      1,
    );

    // The next order goes to B only.
    const next = newOrder();
    expect((await postWebhook("orders/create", shop, next)).status).toBe(200);
    expect(await sendsOf(a.id, shop)).toEqual([orderKey(shop, first.id)]);
    expect(await sendsOf(b.id, shop)).toEqual([orderKey(shop, next.id)]);

    // B authorizing again disconnects nobody.
    await expect(connect(b, shop)).resolves.toEqual({ disconnected: 0 });
    expect(
      await auditOf(a.id, "integration.shopify_disconnected"),
    ).toHaveLength(1);
  });

  it("tenancy: a takeover touches only the workspace that held the shop, and tells it nothing about the new one", async () => {
    const a = await workspace("ten-a");
    const b = await workspace("ten-b");
    const c = await workspace("ten-c");
    const shop = shopOf("ten");
    const shopC = shopOf("ten-c");
    await connect(a, shop);
    await connect(c, shopC);

    await connect(b, shop);

    // C, on another shop, keeps its connection and its orders.
    expect(await secretNames(c.id)).toEqual(CONNECTED_SECRETS);
    expect(await ownersOf(shopC)).toEqual([c.id]);
    expect(await auditOf(c.id, "integration.shopify_disconnected")).toEqual([]);
    const order = newOrder();
    expect((await postWebhook("orders/create", shopC, order)).status).toBe(200);
    expect(await sendsOf(c.id, shopC)).toEqual([orderKey(shopC, order.id)]);
    expect(await sendsOf(a.id, shopC)).toEqual([]);
    expect(await sendsOf(b.id, shopC)).toEqual([]);

    // A's audit trail names neither B nor B's user.
    const trailA = await db
      .select()
      .from(auditEvent)
      .where(eq(auditEvent.workspaceId, a.id));
    expect(trailA.length).toBeGreaterThan(0);
    expect(JSON.stringify(trailA)).not.toContain(b.id);
    expect(JSON.stringify(trailA)).not.toContain(b.userId);
  });

  it("a unique index allows one workspace per shop and one shop per workspace", async () => {
    const a = await workspace("idx-a");
    const b = await workspace("idx-b");
    const shop = shopOf("idx");
    await connect(a, shop);

    await expect(
      db.insert(shopifyConnection).values({ workspaceId: b.id, shop }),
    ).rejects.toMatchObject({
      cause: { code: "23505", constraint_name: "shopify_connection_shop_idx" },
    });
    await expect(
      db
        .insert(shopifyConnection)
        .values({ workspaceId: a.id, shop: shopOf("idx-2") }),
    ).rejects.toMatchObject({
      cause: {
        code: "23505",
        constraint_name: "shopify_connection_workspace_idx",
      },
    });
  });

  it("a workspace that connects another shop stops getting the first shop's orders", async () => {
    const a = await workspace("move-a");
    const before = shopOf("move-1");
    const after = shopOf("move-2");
    await connect(a, before);
    await connect(a, after);

    expect(await ownersOf(before)).toEqual([]);
    expect(await ownersOf(after)).toEqual([a.id]);
    await postWebhook("orders/create", before, newOrder());
    expect(await sendsOf(a.id, before)).toEqual([]);

    // The owner's disconnect removes whichever shop the workspace holds.
    await expect(
      db.transaction((tx) =>
        removeShopifyConnection(tx, {
          workspaceId: a.id,
          audit: { actorType: "user", actorId: a.userId, diff: {} },
        }),
      ),
    ).resolves.toBe(true);
    expect(await ownersOf(after)).toEqual([]);
    expect(await secretNames(a.id)).toEqual([OWNER_SECRET]);
    expect(
      (await auditOf(a.id, "integration.shopify_disconnected")).map((row) => [
        row.resourceId,
        row.diff,
      ]),
    ).toEqual([[after, { shop: after }]]);
  });

  it("an order event that arrives during a disconnect waits for it and stores nothing", async () => {
    const a = await workspace("race-a");
    const shop = shopOf("race");
    await connect(a, shop);

    const removed = gate();
    const release = gate();
    const disconnect = db.transaction(async (tx) => {
      await removeShopifyConnection(tx, {
        workspaceId: a.id,
        shop,
        audit: { actorType: "system", diff: { shop, topic: "test" } },
      });
      removed.open();
      await release.opened;
    });
    await removed.opened;

    const order = newOrder();
    const delivery = Promise.resolve(postWebhook("orders/create", shop, order));
    // It waits on A's connection row instead of reading the old owner.
    expect(await isPending(delivery)).toBe(true);
    release.open();
    await disconnect;

    expect((await delivery).status).toBe(200);
    expect(await sendsOf(a.id, shop)).toEqual([]);
    // After the disconnect, still nothing.
    await postWebhook("orders/create", shop, newOrder());
    expect(await sendsOf(a.id, shop)).toEqual([]);
  });

  it("an order event that arrives during a takeover goes to the new owner", async () => {
    const a = await workspace("swap-a");
    const b = await workspace("swap-b");
    const shop = shopOf("swap");
    await connect(a, shop);

    // B's connect is held up while it removes A: a test transaction holds
    // A's owner row, so the connect stops there, inside its transaction.
    const held = gate();
    const release = gate();
    const holder = db.transaction(async (tx) => {
      await tx
        .select()
        .from(shopifyConnection)
        .where(eq(shopifyConnection.workspaceId, a.id))
        .for("update");
      held.open();
      await release.opened;
    });
    await held.opened;
    const takeover = connect(b, shop);
    expect(await isPending(takeover)).toBe(true);

    // An order event now waits for the connect, then reads its result.
    const order = newOrder();
    const delivery = Promise.resolve(postWebhook("orders/create", shop, order));
    expect(await isPending(delivery)).toBe(true);
    release.open();
    await holder;
    await expect(takeover).resolves.toEqual({ disconnected: 1 });

    expect((await delivery).status).toBe(200);
    expect(await sendsOf(a.id, shop)).toEqual([]);
    expect(await sendsOf(b.id, shop)).toEqual([orderKey(shop, order.id)]);
  });

  it("app/uninstalled disconnects the shop's one owner; a customer redact still erases what a former owner holds", async () => {
    const a = await workspace("gdpr-a");
    const b = await workspace("gdpr-b");
    const shop = shopOf("gdpr");
    await connect(a, shop);
    const first = newOrder();
    await postWebhook("orders/create", shop, first);
    await connect(b, shop);
    const second = newOrder();
    await postWebhook("orders/create", shop, second);

    const uninstall = await postWebhook("app/uninstalled", shop, {
      id: 1,
      myshopify_domain: shop,
    });
    expect(uninstall.status).toBe(200);
    expect(await ownersOf(shop)).toEqual([]);
    expect(await secretNames(b.id)).toEqual([OWNER_SECRET]);
    expect(
      (await auditOf(b.id, "integration.shopify_disconnected")).map(
        (row) => row.diff,
      ),
    ).toEqual([{ shop, topic: "app/uninstalled" }]);
    // A was already disconnected by the takeover: nothing more there.
    expect(
      (await auditOf(a.id, "integration.shopify_disconnected")).map(
        (row) => row.diff,
      ),
    ).toEqual([{ shop, reason: "connected_elsewhere" }]);

    const redact = await postWebhook("customers/redact", shop, {
      shop_domain: shop,
      customer: { id: 1 },
      orders_to_redact: [first.id, second.id],
    });
    expect(redact.status).toBe(200);
    expect(await sendsOf(a.id, shop)).toEqual([]);
    expect(await sendsOf(b.id, shop)).toEqual([]);
  });
});
