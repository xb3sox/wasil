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
  dispatchShopifyOrderEvent,
  isShopifyOrderTopic,
  parseShopifyOrder,
} from "./order-events";
import {
  normalizeShopDomain,
  SHOPIFY_SHOP_DOMAIN_SECRET,
  verifyShopifyWebhookHmac,
} from "./service";

import type { ShopifyOrderEvent } from "./order-events";

/** Every vault row the Shopify integration owns for a workspace. */
const SHOPIFY_SECRET_PATTERN = `${INTEGRATION_SECRET_PREFIX}shopify:%`;

/** Topics that remove the shop's stored credentials. */
const DISCONNECT_TOPICS = new Set(["app/uninstalled", "shop/redact"]);

/**
 * GDPR topics about one customer. Order lookups and order webhooks are
 * passed through and never stored, so there is no Shopify customer record to
 * return or erase (an order notice sent on WhatsApp is part of that
 * customer's WhatsApp conversation, handled like any other message).
 */
const CUSTOMER_TOPICS = new Set(["customers/data_request", "customers/redact"]);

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
  },
) {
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
      logger.info({ topic, disconnected }, "Shopify webhook handled");
    } else if (CUSTOMER_TOPICS.has(topic)) {
      logger.info({ topic }, "Shopify customer webhook: no stored data");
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
