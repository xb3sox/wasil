import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  buildShopifyInstallUrl,
  createShopifyState,
  exchangeShopifyCode,
  lookupShopifyOrder,
  normalizeShopDomain,
  verifyShopifyCallbackHmac,
  verifyShopifyState,
} from "./service";

import type {
  SafeHttpDeps,
  SafeHttpRequestDispatchInput,
} from "../../core/safe-http";

const SHOP = "demo-store.myshopify.com";
const SECRET = "state-signing-secret-for-tests-only";

function mockShopify(
  handler: (input: SafeHttpRequestDispatchInput) => {
    status: number;
    body: unknown;
  },
): {
  deps: { safeHttpDeps: SafeHttpDeps };
  calls: SafeHttpRequestDispatchInput[];
} {
  const calls: SafeHttpRequestDispatchInput[] = [];
  return {
    calls,
    deps: {
      safeHttpDeps: {
        resolveDns: async () => [{ address: "23.227.38.65", family: 4 }],
        requestImpl: async (input) => {
          calls.push(input);
          const { status, body } = handler(input);
          return {
            status,
            headers: { "content-type": "application/json" },
            bodyBuffer: Buffer.from(JSON.stringify(body)),
          };
        },
      },
    },
  };
}

const ORDER = {
  name: "#1001",
  email: "Buyer@Example.com",
  created_at: "2026-11-01T10:00:00Z",
  financial_status: "paid",
  fulfillment_status: "fulfilled",
  total_price: "149.00",
  currency: "SAR",
  cancelled_at: null,
  customer: { phone: "+966500000000" },
  fulfillments: [
    {
      tracking_numbers: ["TRK123"],
      tracking_urls: ["https://track.example.com/TRK123"],
    },
  ],
};

describe("Shopify OAuth", () => {
  it("accepts only myshopify.com shop domains", () => {
    expect(normalizeShopDomain("https://Demo-Store.myshopify.com/")).toBe(SHOP);
    for (const bad of [
      "evil.com",
      "demo.myshopify.com.evil.com",
      "demo.myshopify.com:8443",
      "demo.myshopify.com/admin",
      "127.0.0.1",
    ]) {
      expect(() => normalizeShopDomain(bad)).toThrow(/myshopify\.com/);
    }
  });

  it("builds the install URL with scopes, redirect and state", () => {
    const url = new URL(
      buildShopifyInstallUrl({
        shop: SHOP,
        clientId: "client-1",
        redirectUri:
          "https://app.example.com/api/integrations/shopify/callback",
        state: "abc",
      }),
    );
    expect(url.origin).toBe(`https://${SHOP}`);
    expect(url.pathname).toBe("/admin/oauth/authorize");
    expect(url.searchParams.get("client_id")).toBe("client-1");
    expect(url.searchParams.get("scope")).toBe(
      "read_orders,read_all_orders,read_products",
    );
    expect(url.searchParams.get("state")).toBe("abc");
  });

  it("round-trips signed state and rejects tampering or expiry", () => {
    const now = 1_000_000;
    const state = createShopifyState(
      { workspaceId: "org_1", userId: "user_1", shop: SHOP },
      SECRET,
      now,
    );
    expect(verifyShopifyState(state, SECRET, now + 1000)).toMatchObject({
      workspaceId: "org_1",
      userId: "user_1",
      shop: SHOP,
    });
    expect(() => verifyShopifyState(state, "other-secret", now)).toThrow(
      /invalid or expired/,
    );
    expect(() =>
      verifyShopifyState(state, SECRET, now + 11 * 60 * 1000),
    ).toThrow(/invalid or expired/);

    const [payload, signature] = state.split(".");
    const forged = Buffer.from(
      JSON.stringify({
        workspaceId: "org_victim",
        userId: "user_1",
        shop: SHOP,
        nonce: "x",
        expiresAt: now + 60_000,
      }),
    ).toString("base64url");
    expect(payload).toBeTruthy();
    expect(() =>
      verifyShopifyState(`${forged}.${signature}`, SECRET, now),
    ).toThrow(/invalid or expired/);
  });

  it("verifies the callback HMAC over sorted params", () => {
    const params = {
      code: "auth-code",
      shop: SHOP,
      state: "s",
      timestamp: "1700000000",
    };
    const message =
      "code=auth-code&shop=demo-store.myshopify.com&state=s&timestamp=1700000000";
    const hmac = createHmac("sha256", "client-secret")
      .update(message)
      .digest("hex");

    expect(
      verifyShopifyCallbackHmac({ ...params, hmac }, "client-secret"),
    ).toBe(true);
    expect(
      verifyShopifyCallbackHmac(
        { ...params, code: "other", hmac },
        "client-secret",
      ),
    ).toBe(false);
    expect(verifyShopifyCallbackHmac(params, "client-secret")).toBe(false);
  });

  it("exchanges the code for an access token at the shop only", async () => {
    const { deps, calls } = mockShopify(() => ({
      status: 200,
      body: { access_token: "shpat_test_token", scope: "read_orders" },
    }));

    const token = await exchangeShopifyCode(
      {
        shop: SHOP,
        code: "auth-code",
        clientId: "client-1",
        clientSecret: "client-secret",
      },
      deps,
    );

    expect(token).toBe("shpat_test_token");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url.toString()).toBe(
      `https://${SHOP}/admin/oauth/access_token`,
    );
    expect(JSON.parse(calls[0]?.body ?? "{}")).toEqual({
      client_id: "client-1",
      client_secret: "client-secret",
      code: "auth-code",
    });
  });

  it("fails closed when the token exchange is rejected", async () => {
    const { deps } = mockShopify(() => ({
      status: 400,
      body: { error: "invalid_request" },
    }));
    await expect(
      exchangeShopifyCode(
        { shop: SHOP, code: "x", clientId: "c", clientSecret: "s" },
        deps,
      ),
    ).rejects.toMatchObject({ status: 502 });
  });
});

describe("Shopify order lookup", () => {
  it("returns a minimal order summary with tracking", async () => {
    const { deps, calls } = mockShopify(() => ({
      status: 200,
      body: { orders: [ORDER] },
    }));

    const order = await lookupShopifyOrder(
      {
        shop: SHOP,
        accessToken: "shpat_test_token",
        orderNumber: "1001",
        email: "buyer@example.com",
      },
      deps,
    );

    expect(order).toEqual({
      orderNumber: "#1001",
      createdAt: "2026-11-01T10:00:00Z",
      financialStatus: "paid",
      fulfillmentStatus: "fulfilled",
      totalPrice: "149.00",
      currency: "SAR",
      cancelledAt: null,
      trackingNumbers: ["TRK123"],
      trackingUrls: ["https://track.example.com/TRK123"],
    });
    expect(order).not.toHaveProperty("email");

    const request = calls[0];
    expect(request?.method).toBe("GET");
    expect(request?.headers["x-shopify-access-token"]).toBe("shpat_test_token");
    expect(request?.url.pathname).toBe("/admin/api/2025-07/orders.json");
    expect(request?.url.searchParams.get("name")).toBe("#1001");
    expect(request?.url.searchParams.get("status")).toBe("any");
  });

  it("returns null when the email does not match the order", async () => {
    const { deps } = mockShopify(() => ({
      status: 200,
      body: { orders: [ORDER] },
    }));
    await expect(
      lookupShopifyOrder(
        {
          shop: SHOP,
          accessToken: "t",
          orderNumber: "#1001",
          email: "someone-else@example.com",
        },
        deps,
      ),
    ).resolves.toBeNull();
  });

  it("returns null when no order matches and errors on remote failure", async () => {
    const empty = mockShopify(() => ({ status: 200, body: { orders: [] } }));
    await expect(
      lookupShopifyOrder(
        { shop: SHOP, accessToken: "t", orderNumber: "9999" },
        empty.deps,
      ),
    ).resolves.toBeNull();

    const failing = mockShopify(() => ({
      status: 401,
      body: { errors: "Invalid API key or access token" },
    }));
    await expect(
      lookupShopifyOrder(
        { shop: SHOP, accessToken: "t", orderNumber: "1001" },
        failing.deps,
      ),
    ).rejects.toMatchObject({ status: 502 });
  });
});
