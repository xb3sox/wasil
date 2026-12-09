import { Hono } from "hono";
import * as z from "zod";

import { and, eq, inArray, sql } from "@workspace/db";
import { workspaceSecret } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import { env } from "../../../env";
import {
  enforceAuth,
  enforceOrganizationPermission,
  validate,
} from "../../../middleware";
import { extractRequestAuditMeta, recordAuditEvent } from "../../audit/service";
import {
  decryptWorkspaceSecret,
  encryptWorkspaceSecret,
} from "../../tools/secrets-vault";
import { SHOPIFY_ORDER_TOPICS } from "./order-events";
import {
  buildShopifyInstallUrl,
  createShopifyState,
  exchangeShopifyCode,
  lookupShopifyOrder,
  normalizeShopDomain,
  revokeShopifyAccess,
  SHOPIFY_ACCESS_TOKEN_SECRET,
  SHOPIFY_SHOP_DOMAIN_SECRET,
  subscribeShopifyOrderWebhooks,
  verifyShopifyCallbackHmac,
  verifyShopifyState,
} from "./service";

import type { AuditTx } from "../../audit/service";
import type { ShopifyOAuthState } from "./service";

const CALLBACK_PATH = "/api/integrations/shopify/callback";
const WEBHOOKS_PATH = "/api/integrations/shopify/webhooks";
const SHOPIFY_SECRET_NAMES = [
  SHOPIFY_ACCESS_TOKEN_SECRET,
  SHOPIFY_SHOP_DOMAIN_SECRET,
];

const installSchema = z.object({
  shop: z.string().trim().min(1).max(255),
});

const orderLookupSchema = z.object({
  orderNumber: z
    .string()
    .trim()
    .regex(/^#?[A-Za-z0-9-]{1,32}$/, "Invalid order number"),
  email: z.string().trim().email().max(254),
});

const callbackQuerySchema = z.object({
  code: z.string().min(1).max(512),
  shop: z.string().min(1).max(255),
  state: z.string().min(1).max(2048),
  hmac: z.string().min(1).max(128),
});

interface ShopifyAppConfig {
  clientId: string;
  clientSecret: string;
  baseUrl: string;
}

function getShopifyConfig(): ShopifyAppConfig {
  if (!env.SHOPIFY_CLIENT_ID || !env.SHOPIFY_CLIENT_SECRET || !env.URL) {
    throw new HttpException(HttpStatusCode.SERVICE_UNAVAILABLE, {
      code: "shopify.unconfigured",
      message: "Shopify app credentials are not configured",
    });
  }
  return {
    clientId: env.SHOPIFY_CLIENT_ID,
    clientSecret: env.SHOPIFY_CLIENT_SECRET,
    baseUrl: env.URL.replace(/\/+$/, ""),
  };
}

function verifyCallback(query: Record<string, string>): {
  config: ShopifyAppConfig;
  state: ShopifyOAuthState;
  code: string;
} {
  const config = getShopifyConfig();
  const parsed = callbackQuerySchema.safeParse(query);
  if (
    !parsed.success ||
    !verifyShopifyCallbackHmac(query, config.clientSecret)
  ) {
    throw new HttpException(HttpStatusCode.BAD_REQUEST, {
      code: "shopify.invalid_callback",
      message: "Shopify callback signature is invalid",
    });
  }
  const state = verifyShopifyState(parsed.data.state, config.clientSecret);
  if (state.shop !== normalizeShopDomain(parsed.data.shop)) {
    throw new HttpException(HttpStatusCode.BAD_REQUEST, {
      code: "shopify.invalid_state",
      message: "Shopify OAuth state does not match the shop",
    });
  }
  return { config, state, code: parsed.data.code };
}

async function upsertSecret(
  tx: AuditTx,
  input: { workspaceId: string; name: string; value: string; userId: string },
): Promise<void> {
  const encryptedValue = encryptWorkspaceSecret(
    input.workspaceId,
    input.name,
    input.value,
  );
  await tx
    .insert(workspaceSecret)
    .values({
      workspaceId: input.workspaceId,
      name: input.name,
      encryptedValue,
      keyVersion: 1,
      createdBy: input.userId,
    })
    .onConflictDoUpdate({
      target: [workspaceSecret.workspaceId, workspaceSecret.name],
      set: {
        encryptedValue,
        keyVersion: sql`${workspaceSecret.keyVersion} + 1`,
      },
    });
}

async function readShopifyCredentials(
  workspaceId: string,
): Promise<{ accessToken: string; shop: string }> {
  const rows = await db
    .select()
    .from(workspaceSecret)
    .where(
      and(
        eq(workspaceSecret.workspaceId, workspaceId),
        inArray(workspaceSecret.name, SHOPIFY_SECRET_NAMES),
      ),
    );
  const values = new Map(
    rows.map((row) => [
      row.name,
      decryptWorkspaceSecret(row.workspaceId, row.name, row.encryptedValue),
    ]),
  );
  const accessToken = values.get(SHOPIFY_ACCESS_TOKEN_SECRET);
  const shop = values.get(SHOPIFY_SHOP_DOMAIN_SECRET);
  if (!accessToken || !shop) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "shopify.not_connected",
      message: "Shopify is not connected for this workspace",
    });
  }
  return { accessToken, shop };
}

/**
 * Browser redirect target registered as the Shopify app's redirect URL. Auth
 * is per route: the webhooks mounted next to it are signed, not signed in.
 */
export const shopifyCallbackRouter = new Hono().get(
  "/callback",
  enforceAuth,
  (c, next) =>
    enforceOrganizationPermission({
      organizationId: verifyCallback(c.req.query()).state.workspaceId,
      permissions: { agent: ["tools"] },
    })(c, next),
  async (c) => {
    const { config, state, code } = verifyCallback(c.req.query());
    const userId = c.var.user.id;
    if (state.userId !== userId) {
      throw new HttpException(HttpStatusCode.FORBIDDEN, {
        code: "shopify.invalid_state",
        message: "Shopify OAuth was started by a different user",
      });
    }

    const accessToken = await exchangeShopifyCode({
      shop: state.shop,
      code,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
    });

    await db.transaction(async (tx) => {
      await upsertSecret(tx, {
        workspaceId: state.workspaceId,
        name: SHOPIFY_ACCESS_TOKEN_SECRET,
        value: accessToken,
        userId,
      });
      await upsertSecret(tx, {
        workspaceId: state.workspaceId,
        name: SHOPIFY_SHOP_DOMAIN_SECRET,
        value: state.shop,
        userId,
      });
      await recordAuditEvent(
        {
          workspaceId: state.workspaceId,
          actorType: "user",
          actorId: userId,
          action: "integration.shopify_connected",
          resourceType: "integration",
          resourceId: state.shop,
          ...extractRequestAuditMeta(c),
          diff: { shop: state.shop },
        },
        tx,
      );
    });

    // Order events for WhatsApp templates (#532). Best effort: the store
    // stays connected without them, and reconnecting subscribes again.
    const topics = await subscribeShopifyOrderWebhooks({
      shop: state.shop,
      accessToken,
      address: `${config.baseUrl}${WEBHOOKS_PATH}`,
      topics: Object.keys(SHOPIFY_ORDER_TOPICS),
    }).catch(() => []);
    logger.info(
      { subscribed: topics.length },
      "Shopify order webhooks subscribed",
    );

    return c.redirect(`${config.baseUrl}/dashboard?shopify=connected`, 302);
  },
);

/** Workspace-scoped Shopify endpoints: /organizations/:id/integrations/shopify */
export const shopifyRouter = new Hono()
  .use(enforceAuth)
  .use((c, next) =>
    enforceOrganizationPermission({
      organizationId: c.req.param("id"),
      permissions: { agent: ["tools"] },
    })(c, next),
  )
  .post("/install", validate("json", installSchema), async (c) => {
    const config = getShopifyConfig();
    const shop = normalizeShopDomain(c.req.valid("json").shop);
    const state = createShopifyState(
      {
        workspaceId: c.req.param("id") ?? "",
        userId: c.var.user.id,
        shop,
      },
      config.clientSecret,
    );
    const url = buildShopifyInstallUrl({
      shop,
      clientId: config.clientId,
      redirectUri: `${config.baseUrl}${CALLBACK_PATH}`,
      state,
    });
    return c.json({ url });
  })
  .post("/orders/lookup", validate("json", orderLookupSchema), async (c) => {
    const workspaceId = c.req.param("id") ?? "";
    const body = c.req.valid("json");

    const { accessToken, shop } = await readShopifyCredentials(workspaceId);

    const order = await lookupShopifyOrder({
      shop,
      accessToken,
      orderNumber: body.orderNumber,
      email: body.email,
    });
    if (!order) {
      throw new HttpException(HttpStatusCode.NOT_FOUND, {
        code: "shopify.order_not_found",
        message: "No matching order was found",
      });
    }
    return c.json({ order });
  })
  .delete("/", async (c) => {
    const workspaceId = c.req.param("id") ?? "";
    const userId = c.var.user.id;
    const { accessToken, shop } = await readShopifyCredentials(workspaceId);
    // Best effort: the local credentials are removed even if Shopify is down;
    // the owner can still uninstall the app from the Shopify admin.
    const isRevoked = await revokeShopifyAccess({ shop, accessToken }).catch(
      () => false,
    );

    await db.transaction(async (tx) => {
      await tx
        .delete(workspaceSecret)
        .where(
          and(
            eq(workspaceSecret.workspaceId, workspaceId),
            inArray(workspaceSecret.name, SHOPIFY_SECRET_NAMES),
          ),
        );
      await recordAuditEvent(
        {
          workspaceId,
          actorType: "user",
          actorId: userId,
          action: "integration.shopify_disconnected",
          resourceType: "integration",
          resourceId: shop,
          ...extractRequestAuditMeta(c),
          diff: { shop, isRevoked },
        },
        tx,
      );
    });

    return c.json({ disconnected: true, isRevoked });
  });
