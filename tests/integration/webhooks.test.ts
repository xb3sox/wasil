import { describe, expect, it } from "vitest";
import { GET as waVerifyGET, POST as whatsappPOST } from "@/app/api/webhooks/whatsapp/route";
import { POST as billingWebhookPOST } from "@/app/api/billing/webhook/route";
import { WHATSAPP_APP_SECRET, STRIPE_WEBHOOK_SECRET } from "@/lib/server/config";
import { buildRequest, callRoute, jsonOf, uniqueIp } from "./helpers";
import { drainAfterCallbacks } from "../setup/next-context";
import { createHmac } from "node:crypto";

/**
 * ISSUE-031 integration suite — webhook fail-closed signature gates.
 * Pins:
 *  - billing/webhook/route.ts:59-75: missing stripe-signature → 400; tampered
 *    HMAC → 400 (constructEventAsync fail-closed); a VALID signature for an
 *    unhandled event type → 200 {received:true} (ack contract, line 144-148).
 *  - webhooks/whatsapp/route.ts:99-119: without the X-Hub-Signature-256
 *    header → 401; wrong HMAC → 401 (timing-safe compare); a valid HMAC with
 *    a message-free payload → 200 {received:true} (fast-ack contract).
 * Secrets are provided by tests/setup/env.ts so both gates are CONFIGURED —
 * the unconfigured 503 paths are separate fail-closed behaviors (noted in
 * ISSUE-031 as covered by route code review; env-level pinning would need a
 * second process with different config imports).
 */

const waSignedBody = (raw: string) => ({
  "content-type": "application/json",
  "x-hub-signature-256": `sha256=${createHmac("sha256", WHATSAPP_APP_SECRET).update(raw).digest("hex")}`,
});

const stripeSigned = (raw: string) => {
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", STRIPE_WEBHOOK_SECRET).update(`${t}.${raw}`).digest("hex");
  return { "content-type": "application/json", "stripe-signature": `t=${t},v1=${v1}` };
};

describe("billing webhook — Stripe signature gate (billing/webhook/route.ts:59-75)", () => {
  it("accepts a VALID signature and acks an unhandled event type with 200", async () => {
    const raw = JSON.stringify({ id: "evt_test_unhandled", type: "payout.created", data: { object: {} } });
    const res = await callRoute(
      billingWebhookPOST,
      buildRequest("/api/billing/webhook", { method: "POST", headers: stripeSigned(raw), body: raw }),
      { scopeHeaders: {} },
    );
    expect(res.status).toBe(200);
    await expect(jsonOf(res)).resolves.toEqual({ received: true });
  });

  it("rejects a missing stripe-signature header with 400 (line 60)", async () => {
    const raw = JSON.stringify({ id: "evt_x", type: "payout.created", data: { object: {} } });
    const res = await callRoute(
      billingWebhookPOST,
      buildRequest("/api/billing/webhook", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: raw,
      }),
      { scopeHeaders: {} },
    );
    expect(res.status).toBe(400);
  });

  it("rejects a TAMPERED signature with 400 — fail closed (line 71-75)", async () => {
    const raw = JSON.stringify({
      id: "evt_test_tamper",
      type: "checkout.session.completed",
      data: { object: { metadata: { orgId: "org_x", plan: "ENTERPRISE" } } },
    });
    const headers = stripeSigned(raw);
    headers["stripe-signature"] = `t=${Math.floor(Date.now() / 1000)},v1=${"0".repeat(64)}`;
    const res = await callRoute(
      billingWebhookPOST,
      buildRequest("/api/billing/webhook", { method: "POST", headers, body: raw }),
      { scopeHeaders: {} },
    );
    expect(res.status).toBe(400);
  });
});

describe("WhatsApp webhook — X-Hub-Signature-256 gate (webhooks/whatsapp/route.ts:99-119)", () => {
  const payload = JSON.stringify({ entry: [{ changes: [{ value: { messages: [] } }] }] });

  it("rejects a missing signature header with 401 (line 108)", async () => {
    const res = await callRoute(
      whatsappPOST,
      buildRequest("/api/webhooks/whatsapp", {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
        body: payload,
      }),
      { scopeHeaders: {} },
    );
    expect(res.status).toBe(401);
    await drainAfterCallbacks(); // after() is registered BEFORE the gate
  });

  it("rejects a WRONG signature with 401 — timing-safe compare (line 119)", async () => {
    const res = await callRoute(
      whatsappPOST,
      buildRequest("/api/webhooks/whatsapp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": uniqueIp(),
          "x-hub-signature-256": `sha256=${"a".repeat(64)}`,
        },
        body: payload,
      }),
      { scopeHeaders: {} },
    );
    expect(res.status).toBe(401);
    await drainAfterCallbacks();
  });

  it("accepts a VALID signature and fast-acks message-free payloads with 200", async () => {
    const res = await callRoute(
      whatsappPOST,
      buildRequest("/api/webhooks/whatsapp", {
        method: "POST",
        headers: waSignedBody(payload),
        body: payload,
      }),
      { scopeHeaders: {} },
    );
    expect(res.status).toBe(200);
    await expect(jsonOf(res)).resolves.toEqual({ received: true });
    await drainAfterCallbacks(); // no deferred turns — payload carried no messages
  });
});

describe("Meta verification handshake (webhooks/whatsapp GET, route.ts:21-61)", () => {
  it("returns 403 for an unknown verify token (no rows seeded)", async () => {
    const res = await callRoute(
      waVerifyGET,
      buildRequest(
        `/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${"t".repeat(32)}&hub.challenge=12345`,
      ),
      { scopeHeaders: { "x-real-ip": uniqueIp() } },
    );
    expect(res.status).toBe(403);
  });
});
