/**
 * Issue #107 review (M4): Meta delivers every customer's Messenger,
 * Instagram and WhatsApp webhooks from one shared pool of addresses, and
 * each delivery is authenticated by its HMAC signature. The global per-IP
 * flood guard must not let one busy workspace's deliveries throttle every
 * other workspace's: validly signed webhook POSTs get their own, generous
 * bucket. Unsigned or badly signed POSTs stay on the strict per-IP bucket,
 * checked before the body is read.
 */
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { HttpException } from "@workspace/shared/utils";

import {
  createGlobalIpRateLimitMiddleware,
  isSignedWebhookRequest,
  markSignedWebhookVerified,
  memoryRateLimitStore,
  resetRateLimiterStore,
  setRateLimitStoreForTest,
  setTrustedProxyProviderForTest,
} from "../modules/abuse/rate-limiter";

import type { Context } from "hono";

const META_IP = "173.252.127.1";
const VALID = "sha256=valid";

const buildApp = () => {
  let bodiesRead = 0;
  // Stands in for the real routes: the signature is checked over the body.
  const receive = async (c: Context) => {
    await c.req.arrayBuffer();
    bodiesRead += 1;
    if (c.req.header("x-hub-signature-256") !== VALID) {
      return c.text("unsigned", 401);
    }
    markSignedWebhookVerified(c);
    return c.text("ok");
  };
  const app = new Hono()
    .basePath("/api")
    .use(
      createGlobalIpRateLimitMiddleware({
        limit: 2,
        signedWebhookLimit: 5,
        windowMs: 60_000,
      }),
    )
    .get("/ping", (c) => c.text("ok"))
    .post("/channels/meta/webhook", receive)
    .post("/whatsapp/webhook", receive)
    .get("/channels/meta/webhook", (c) => c.text("ok"))
    .onError((error, c) =>
      c.text(
        "error",
        error instanceof HttpException && error.status === 429 ? 429 : 500,
      ),
    );
  const send = (path: string, signature?: string, method = "POST") =>
    app.request(`http://localhost/api${path}`, {
      method,
      headers: {
        "x-forwarded-for": META_IP,
        ...(signature ? { "x-hub-signature-256": signature } : {}),
      },
      ...(method === "POST" ? { body: "{}" } : {}),
    });
  return { send, bodiesRead: () => bodiesRead };
};

/** Sends one request after the other; each entry starts its request. */
const statusesOf = async (
  requests: Array<() => Response | Promise<Response>>,
) => {
  const statuses: number[] = [];
  for (const request of requests) statuses.push((await request()).status);
  return statuses;
};

describe("signed webhooks and the global per-IP limit", () => {
  beforeEach(() => {
    resetRateLimiterStore();
    setRateLimitStoreForTest(memoryRateLimitStore);
    setTrustedProxyProviderForTest("forwarded");
  });

  afterEach(() => {
    setRateLimitStoreForTest(null);
    setTrustedProxyProviderForTest(null);
    resetRateLimiterStore();
  });

  it("knows the signed webhook deliveries (POST only)", async () => {
    const app = new Hono()
      .basePath("/api")
      .all("*", (c) => c.json(isSignedWebhookRequest(c)));
    const check = async (method: string, path: string) =>
      (await app.request(`http://localhost${path}`, { method })).json();
    expect(await check("POST", "/api/channels/meta/webhook")).toBe(true);
    expect(await check("POST", "/api/whatsapp/webhook")).toBe(true);
    // Meta's verification handshake is unsigned: the normal limit applies.
    expect(await check("GET", "/api/channels/meta/webhook")).toBe(false);
    expect(await check("POST", "/api/channels/meta/oauth/callback")).toBe(
      false,
    );
  });

  it("gives validly signed deliveries their own bucket", async () => {
    const { send } = buildApp();

    // Past the global limit of 2, up to the signed limit of 5.
    const statuses = [];
    for (let i = 0; i < 3; i++) {
      statuses.push((await send("/channels/meta/webhook", VALID)).status);
      statuses.push((await send("/whatsapp/webhook", VALID)).status);
    }
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);

    // ...and they never used up the address's global bucket.
    expect(
      await statusesOf([
        () => send("/ping", undefined, "GET"),
        () => send("/channels/meta/webhook", undefined, "GET"),
        () => send("/ping", undefined, "GET"),
      ]),
    ).toEqual([200, 200, 429]);
  });

  it("keeps unsigned and badly signed POSTs on the strict bucket, checked before the body is read", async () => {
    const app = buildApp();

    expect(
      await statusesOf([
        () => app.send("/channels/meta/webhook"),
        () => app.send("/whatsapp/webhook", "sha256=forged"),
        () => app.send("/channels/meta/webhook", "sha256=forged"),
        () => app.send("/whatsapp/webhook"),
      ]),
    ).toEqual([401, 401, 429, 429]);
    // The refused ones never reached the route.
    expect(app.bodiesRead()).toBe(2);
    // The address's global bucket is the one they used up.
    expect((await app.send("/ping", undefined, "GET")).status).toBe(429);
  });

  it("does not let forged deliveries ride on valid ones", async () => {
    const app = buildApp();

    expect(
      await statusesOf([
        () => app.send("/channels/meta/webhook", VALID),
        () => app.send("/channels/meta/webhook", "sha256=forged"),
        () => app.send("/whatsapp/webhook", VALID),
        () => app.send("/whatsapp/webhook", "sha256=forged"),
        () => app.send("/channels/meta/webhook", "sha256=forged"),
      ]),
    ).toEqual([200, 401, 200, 401, 429]);
  });
});
