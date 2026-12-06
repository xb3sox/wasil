import { Hono } from "hono";
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  SHOPIFY_ACCESS_TOKEN_SECRET,
  SHOPIFY_SHOP_DOMAIN_SECRET,
  verifyShopifyWebhookHmac,
} from "./service";
import { createShopifyWebhookRouter, disconnectShopifyShop } from "./webhooks";

import type { ShopifyCredentialStore } from "./webhooks";

const SHOP = "demo-store.myshopify.com";
const OTHER_SHOP = "other-store.myshopify.com";
const SECRET = "webhook-signing-secret-for-tests-only";

function sign(body: string, secret = SECRET): string {
  return createHmac("sha256", secret).update(body, "utf8").digest("base64");
}

/** Vault rows per workspace, as the router's store sees them. */
function memoryStore(): {
  store: ShopifyCredentialStore;
  vault: Map<string, Map<string, string>>;
  removals: { workspaceId: string; shop: string; topic: string }[];
} {
  const vault = new Map<string, Map<string, string>>([
    [
      "org_a",
      new Map([
        [SHOPIFY_ACCESS_TOKEN_SECRET, "shpat_a"],
        [SHOPIFY_SHOP_DOMAIN_SECRET, SHOP],
        ["MY_API_KEY", "owner-secret"],
      ]),
    ],
    [
      "org_b",
      new Map([
        [SHOPIFY_ACCESS_TOKEN_SECRET, "shpat_b"],
        [SHOPIFY_SHOP_DOMAIN_SECRET, OTHER_SHOP],
      ]),
    ],
  ]);
  const removals: { workspaceId: string; shop: string; topic: string }[] = [];
  return {
    vault,
    removals,
    store: {
      listConnectedShops: async () =>
        [...vault.entries()].flatMap(([workspaceId, secrets]) => {
          const shop = secrets.get(SHOPIFY_SHOP_DOMAIN_SECRET);
          return shop ? [{ workspaceId, shop }] : [];
        }),
      removeCredentials: async (workspaceId, input) => {
        const secrets = vault.get(workspaceId);
        for (const name of secrets?.keys() ?? []) {
          if (name.startsWith("integration:shopify:")) secrets?.delete(name);
        }
        removals.push({ workspaceId, ...input });
      },
    },
  };
}

function buildApp(
  store: ShopifyCredentialStore,
  clientSecret: string | null = SECRET,
) {
  return new Hono().route(
    "/webhooks",
    createShopifyWebhookRouter({
      getClientSecret: () => clientSecret ?? undefined,
      store,
    }),
  );
}

function post(
  app: Hono,
  topic: string,
  body: string,
  hmac: string | null = sign(body),
) {
  return app.request("/webhooks", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-shopify-topic": topic,
      "x-shopify-shop-domain": SHOP,
      ...(hmac === null ? {} : { "x-shopify-hmac-sha256": hmac }),
    },
    body,
  });
}

describe("Shopify webhook HMAC", () => {
  const body = JSON.stringify({ shop_domain: SHOP });

  it("accepts the base64 HMAC-SHA256 of the raw body", () => {
    expect(
      verifyShopifyWebhookHmac(Buffer.from(body), sign(body), SECRET),
    ).toBe(true);
  });

  it("rejects a missing, malformed, wrong-key or wrong-body signature", () => {
    const raw = Buffer.from(body);
    expect(verifyShopifyWebhookHmac(raw, undefined, SECRET)).toBe(false);
    expect(verifyShopifyWebhookHmac(raw, "", SECRET)).toBe(false);
    expect(verifyShopifyWebhookHmac(raw, "not base64!", SECRET)).toBe(false);
    expect(verifyShopifyWebhookHmac(raw, sign(body, "other"), SECRET)).toBe(
      false,
    );
    expect(
      verifyShopifyWebhookHmac(Buffer.from(`${body} `), sign(body), SECRET),
    ).toBe(false);
  });
});

describe("Shopify mandatory webhooks", () => {
  it("returns 401 and changes nothing on a bad HMAC", async () => {
    const { store, vault, removals } = memoryStore();
    const app = buildApp(store);
    const body = JSON.stringify({ id: 1 });

    for (const hmac of [null, sign(body, "wrong-secret"), "garbage"]) {
      const response = await post(app, "app/uninstalled", body, hmac);
      expect(response.status).toBe(401);
    }
    expect(removals).toEqual([]);
    expect(vault.get("org_a")?.get(SHOPIFY_ACCESS_TOKEN_SECRET)).toBe(
      "shpat_a",
    );
  });

  it("returns 401 when the app secret is not configured", async () => {
    const { store } = memoryStore();
    const body = JSON.stringify({ id: 1 });
    const response = await post(buildApp(store, null), "app/uninstalled", body);
    expect(response.status).toBe(401);
  });

  it("revokes the stored token on app/uninstalled, idempotently", async () => {
    const { store, vault, removals } = memoryStore();
    const app = buildApp(store);
    const body = JSON.stringify({ id: 1, myshopify_domain: SHOP });

    const first = await post(app, "app/uninstalled", body);
    expect(first.status).toBe(200);
    expect([...(vault.get("org_a")?.keys() ?? [])]).toEqual(["MY_API_KEY"]);
    // Another shop's connection is untouched.
    expect(vault.get("org_b")?.get(SHOPIFY_ACCESS_TOKEN_SECRET)).toBe(
      "shpat_b",
    );
    expect(removals).toEqual([
      { workspaceId: "org_a", shop: SHOP, topic: "app/uninstalled" },
    ]);

    const again = await post(app, "app/uninstalled", body);
    expect(again.status).toBe(200);
    expect(removals).toHaveLength(1);
  });

  it("deletes the shop's credentials on shop/redact", async () => {
    const { store, vault } = memoryStore();
    const body = JSON.stringify({ shop_id: 1, shop_domain: SHOP });
    const response = await post(buildApp(store), "shop/redact", body);
    expect(response.status).toBe(200);
    expect(vault.get("org_a")?.has(SHOPIFY_ACCESS_TOKEN_SECRET)).toBe(false);
  });

  it("acknowledges customer data requests and redactions (no customer data is stored)", async () => {
    const { store, removals } = memoryStore();
    const app = buildApp(store);
    const body = JSON.stringify({
      shop_domain: SHOP,
      customer: { id: 1, email: "buyer@example.com" },
      orders_requested: [1001],
    });
    for (const topic of ["customers/data_request", "customers/redact"]) {
      const response = await post(app, topic, body);
      expect(response.status).toBe(200);
    }
    expect(removals).toEqual([]);
  });

  it("acknowledges an unknown topic without changes", async () => {
    const { store, removals } = memoryStore();
    const body = JSON.stringify({});
    const response = await post(buildApp(store), "orders/create", body);
    expect(response.status).toBe(200);
    expect(removals).toEqual([]);
  });
});

describe("disconnectShopifyShop", () => {
  it("ignores a domain that is not a myshopify.com shop", async () => {
    const { store, removals } = memoryStore();
    await expect(
      disconnectShopifyShop("evil.com", "app/uninstalled", store),
    ).resolves.toBe(0);
    expect(removals).toEqual([]);
  });
});
