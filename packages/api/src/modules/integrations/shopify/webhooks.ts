import { Hono } from "hono";
import * as z from "zod";

import { and, eq, like } from "@workspace/db";
import { workspaceSecret } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { logger } from "@workspace/shared/logger";

import { env } from "../../../env";
import { recordAuditEvent } from "../../audit/service";
import {
  decryptWorkspaceSecret,
  INTEGRATION_SECRET_PREFIX,
} from "../../tools/secrets-vault";
import {
  dbShopifyOrderDataStore,
  dispatchShopifyOrderEvent,
  isShopifyOrderTopic,
  parseShopifyOrder,
  shopifyOrderIdSchema,
} from "./order-events";
import {
  normalizeShopDomain,
  SHOPIFY_SHOP_DOMAIN_SECRET,
  verifyShopifyWebhookHmac,
} from "./service";

import type { ShopifyOrderDataStore, ShopifyOrderEvent } from "./order-events";

/** Every vault row the Shopify integration owns for a workspace. */
const SHOPIFY_SECRET_PATTERN = `${INTEGRATION_SECRET_PREFIX}shopify:%`;

/** Topics that remove the shop's stored credentials. */
const DISCONNECT_TOPICS = new Set(["app/uninstalled", "shop/redact"]);

/**
 * GDPR topics about one customer. Order lookups are passed through and never
 * stored; order webhooks leave a send-log row and, when sent, the WhatsApp
 * message filled from the order (#532). A redact erases both for the listed
 * orders; a data request tells each workspace holding them where they are.
 */
const CUSTOMER_TOPICS = new Set(["customers/data_request", "customers/redact"]);

const customerRequestSchema = z
  .object({
    orders_to_redact: z.array(shopifyOrderIdSchema).nullable().optional(),
    orders_requested: z.array(shopifyOrderIdSchema).nullable().optional(),
  })
  .loose();

export interface ShopifyCredentialStore {
  /** Workspaces with a Shopify connection and the shop each one is for. */
  listConnectedShops: () => Promise<{ workspaceId: string; shop: string }[]>;
  /** Deletes the workspace's `integration:shopify:*` rows (disconnects it). */
  removeCredentials: (
    workspaceId: string,
    input: { shop: string; topic: string },
  ) => Promise<void>;
}

export interface ShopifyWebhookDeps {
  getClientSecret: () => string | undefined;
  store: ShopifyCredentialStore;
  /** Sends a workspace's WhatsApp template for an order event (#532). */
  dispatchOrderEvent?: (
    workspaceId: string,
    event: ShopifyOrderEvent,
  ) => Promise<unknown>;
  /** What order events left, for the GDPR topics (#532). */
  orderData?: ShopifyOrderDataStore;
}

/**
 * Hands an order event to every workspace connected to the shop. A failure
 * throws (500) so Shopify retries; workspaces already handled skip the
 * retry (each event is logged once per workspace). Returns how many
 * workspaces it was handed to.
 */
export async function handleShopifyOrderEvent(
  rawShop: string,
  topic: string,
  rawBody: Buffer,
  deps: Required<Pick<ShopifyWebhookDeps, "store" | "dispatchOrderEvent">>,
): Promise<number> {
  if (!isShopifyOrderTopic(topic)) return 0;
  let shop: string;
  try {
    shop = normalizeShopDomain(rawShop);
  } catch {
    return 0;
  }
  const order = parseShopifyOrder(rawBody);
  if (!order) return 0;
  const connected = await deps.store.listConnectedShops();
  const workspaceIds = connected
    .filter((entry) => entry.shop === shop)
    .map((entry) => entry.workspaceId);
  for (const workspaceId of workspaceIds) {
    await deps.dispatchOrderEvent(workspaceId, { topic, shop, order });
  }
  return workspaceIds.length;
}

/**
 * A customer's GDPR request: `customers/redact` erases what the listed
 * orders' events left, `customers/data_request` reports where it is. Returns
 * how many workspaces held any; 0 for another topic, shop or body.
 */
export async function handleShopifyCustomerRequest(
  rawShop: string,
  topic: string,
  rawBody: Buffer,
  orderData: ShopifyOrderDataStore,
): Promise<number> {
  if (!CUSTOMER_TOPICS.has(topic)) return 0;
  let shop: string;
  try {
    shop = normalizeShopDomain(rawShop);
  } catch {
    return 0;
  }
  let body: z.infer<typeof customerRequestSchema>;
  try {
    const parsed = customerRequestSchema.safeParse(
      JSON.parse(rawBody.toString("utf8")),
    );
    if (!parsed.success) return 0;
    body = parsed.data;
  } catch {
    return 0;
  }
  if (topic === "customers/redact") {
    const orderIds = body.orders_to_redact ?? [];
    return orderIds.length ? orderData.erase({ shop, orderIds, topic }) : 0;
  }
  const orderIds = body.orders_requested ?? [];
  return orderIds.length ? orderData.report({ shop, orderIds, topic }) : 0;
}

/**
 * Disconnects every workspace connected to `rawShop`. Returns how many were
 * disconnected; 0 when none is (already) connected, so retries are no-ops.
 */
export async function disconnectShopifyShop(
  rawShop: string,
  topic: string,
  store: ShopifyCredentialStore,
): Promise<number> {
  let shop: string;
  try {
    shop = normalizeShopDomain(rawShop);
  } catch {
    return 0;
  }
  const connected = await store.listConnectedShops();
  const workspaceIds = connected
    .filter((entry) => entry.shop === shop)
    .map((entry) => entry.workspaceId);
  for (const workspaceId of workspaceIds) {
    await store.removeCredentials(workspaceId, { shop, topic });
  }
  return workspaceIds.length;
}

/** Erases what every order event of the shop left (`shop/redact`). */
async function eraseShopOrderData(
  rawShop: string,
  orderData: ShopifyOrderDataStore,
): Promise<number> {
  let shop: string;
  try {
    shop = normalizeShopDomain(rawShop);
  } catch {
    return 0;
  }
  return orderData.erase({ shop, orderIds: null, topic: "shop/redact" });
}

export const dbShopifyCredentialStore: ShopifyCredentialStore = {
  listConnectedShops: async () => {
    const rows = await db
      .select({
        workspaceId: workspaceSecret.workspaceId,
        name: workspaceSecret.name,
        encryptedValue: workspaceSecret.encryptedValue,
      })
      .from(workspaceSecret)
      .where(eq(workspaceSecret.name, SHOPIFY_SHOP_DOMAIN_SECRET));
    return rows.flatMap((row) => {
      try {
        const shop = decryptWorkspaceSecret(
          row.workspaceId,
          row.name,
          row.encryptedValue,
        );
        return [{ workspaceId: row.workspaceId, shop }];
      } catch {
        return [];
      }
    });
  },
  removeCredentials: async (workspaceId, { shop, topic }) => {
    await db.transaction(async (tx) => {
      const deleted = await tx
        .delete(workspaceSecret)
        .where(
          and(
            eq(workspaceSecret.workspaceId, workspaceId),
            like(workspaceSecret.name, SHOPIFY_SECRET_PATTERN),
          ),
        )
        .returning({ id: workspaceSecret.id });
      if (deleted.length === 0) return;
      await recordAuditEvent(
        {
          workspaceId,
          actorType: "system",
          action: "integration.shopify_disconnected",
          resourceType: "integration",
          resourceId: shop,
          diff: { shop, topic },
        },
        tx,
      );
    });
  },
};

const webhookShopSchema = z
  .object({
    shop_domain: z.string().optional(),
    myshopify_domain: z.string().optional(),
  })
  .loose();

/** The shop a webhook is about: its header, else the payload's domain. */
function shopFromRequest(headerShop: string | undefined, rawBody: Buffer) {
  if (headerShop) return headerShop;
  try {
    const parsed = webhookShopSchema.safeParse(
      JSON.parse(rawBody.toString("utf8")),
    );
    if (!parsed.success) return "";
    return parsed.data.shop_domain ?? parsed.data.myshopify_domain ?? "";
  } catch {
    return "";
  }
}

/**
 * Shopify's mandatory webhooks (app/uninstalled and the GDPR topics) and the
 * order topics subscribed on connect (#532), all on one URL. Only a request
 * signed with the app secret is acted on; anything else gets 401. Signed
 * requests get 200 once handled, so Shopify does not retry them.
 */
export function createShopifyWebhookRouter(
  deps: ShopifyWebhookDeps = {
    getClientSecret: () => env.SHOPIFY_CLIENT_SECRET,
    store: dbShopifyCredentialStore,
    orderData: dbShopifyOrderDataStore,
  },
) {
  const orderData = deps.orderData ?? dbShopifyOrderDataStore;
  return new Hono().post("/", async (c) => {
    const rawBody = Buffer.from(await c.req.arrayBuffer());
    const clientSecret = deps.getClientSecret();
    if (
      !clientSecret ||
      !verifyShopifyWebhookHmac(
        rawBody,
        c.req.header("x-shopify-hmac-sha256"),
        clientSecret,
      )
    ) {
      return c.json({ error: "invalid_signature" }, 401);
    }

    const topic = c.req.header("x-shopify-topic") ?? "";
    if (DISCONNECT_TOPICS.has(topic)) {
      const shop = shopFromRequest(
        c.req.header("x-shopify-shop-domain"),
        rawBody,
      );
      const disconnected = await disconnectShopifyShop(shop, topic, deps.store);
      // 48 hours after an uninstall: nothing of the shop's orders is kept.
      const erased =
        topic === "shop/redact" ? await eraseShopOrderData(shop, orderData) : 0;
      logger.info({ topic, disconnected, erased }, "Shopify webhook handled");
    } else if (CUSTOMER_TOPICS.has(topic)) {
      const workspaces = await handleShopifyCustomerRequest(
        shopFromRequest(c.req.header("x-shopify-shop-domain"), rawBody),
        topic,
        rawBody,
        orderData,
      );
      logger.info({ topic, workspaces }, "Shopify customer webhook handled");
    } else if (isShopifyOrderTopic(topic)) {
      const workspaces = await handleShopifyOrderEvent(
        shopFromRequest(c.req.header("x-shopify-shop-domain"), rawBody),
        topic,
        rawBody,
        {
          store: deps.store,
          dispatchOrderEvent:
            deps.dispatchOrderEvent ?? dispatchShopifyOrderEvent,
        },
      );
      logger.info({ topic, workspaces }, "Shopify order webhook handled");
    }
    return c.json({ received: true }, 200);
  });
}

export const shopifyWebhookRouter = createShopifyWebhookRouter();
