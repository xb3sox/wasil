import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { POST as whatsappPOST } from "@/app/api/webhooks/whatsapp/route";
import { WHATSAPP_APP_SECRET } from "@/lib/server/config";
import { markReplaySeen, isStaleWaTimestamp, resetReplayCacheForTests, REPLAY_WINDOW_SEC } from "@/lib/server/webhook-replay";
import { db } from "@/lib/db";
import { buildRequest, callRoute, jsonOf, seedAgent, seedOrg, uniq } from "./helpers";
import { drainAfterCallbacks } from "../setup/next-context";

/**
 * ISSUE-012 integration suite — webhook replay tolerance + seen-id cache.
 * Pins webhooks/whatsapp/route.ts (replay guard block): a captured-and-replayed
 * SIGNED payload carries a valid HMAC forever, so the replay guard is the
 * second gate. Matrix here (missing/tampered signature → 401 and unconfigured
 * → 503 are pinned by webhooks.test.ts):
 *  - stale Meta timestamp (> 5 min old) → 200 ACK + NO turn enqueued (no state change);
 *  - fresh timestamp → processed exactly once;
 *  - SAME message id redelivered (same bytes, valid HMAC) → processed once,
 *    the redelivery is a silent no-op (claim cache; DB providerMessageId
 *    remains the backstop for cache misses);
 *  - payload WITHOUT a timestamp field → still processed (absence is not
 *    rejected — a reject would loop Meta redeliveries; cache + DB cover it).
 * Chat engine mocked at the module boundary (same constraint as
 * whatsapp-routing.test.ts): signature verification + replay guard + tenant
 * lookup run REAL; runChatTurn call count is the processing observable.
 */

const chat = vi.hoisted(() => ({
  runChatTurn: vi.fn(),
  resolveWhatsAppConversation: vi.fn(),
}));
vi.mock("@/lib/server/chat-engine", () => chat);

const signedHeaders = (raw: string) => ({
  "content-type": "application/json",
  "x-hub-signature-256": `sha256=${createHmac("sha256", WHATSAPP_APP_SECRET).update(raw).digest("hex")}`,
});

function waPayload(opts: { phoneNumberId: string; from: string; waMessageId: string; timestamp?: string }) {
  return JSON.stringify({
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: opts.phoneNumberId },
              contacts: [{ wa_id: opts.from, profile: { name: "سارة" } }],
              // timestamp omitted entirely when undefined (absence case)
              ...(opts.timestamp !== undefined
                ? { messages: [{ from: opts.from, id: opts.waMessageId, timestamp: opts.timestamp, type: "text", text: { body: "مرحبا" } }] }
                : { messages: [{ from: opts.from, id: opts.waMessageId, type: "text", text: { body: "مرحبا" } }] }),
            },
          },
        ],
      },
    ],
  });
}

async function postSigned(raw: string): Promise<Response> {
  return callRoute(
    whatsappPOST,
    buildRequest("/api/webhooks/whatsapp", { method: "POST", headers: signedHeaders(raw), body: raw }),
    { scopeHeaders: {} },
  );
}

let pnId: string;

beforeEach(async () => {
  resetReplayCacheForTests();
  chat.runChatTurn.mockReset();
  chat.runChatTurn.mockImplementation(() => (async function* () {})());
  chat.resolveWhatsAppConversation.mockReset();
  chat.resolveWhatsAppConversation.mockResolvedValue(uniq("waconv"));
  const org = await seedOrg();
  await seedAgent(org.id);
  pnId = uniq("pn_replay");
  await db.channelConnection.create({
    data: { orgId: org.id, channelType: "WHATSAPP", status: "CONNECTED", phoneNumberId: pnId },
  });
});

describe("WhatsApp webhook — replay tolerance + seen-id cache (ISSUE-012)", () => {
  it("DROPS a stale-timestamp message (older than the tolerance) — 200 ack, zero turns enqueued", async () => {
    const staleSec = Math.floor(Date.now() / 1000) - REPLAY_WINDOW_SEC - 60;
    const raw = waPayload({ phoneNumberId: pnId, from: "966502220001", waMessageId: uniq("wamid"), timestamp: String(staleSec) });
    const res = await postSigned(raw);
    expect(res.status).toBe(200);
    await expect(jsonOf(res)).resolves.toEqual({ received: true });
    await drainAfterCallbacks();
    expect(chat.runChatTurn).not.toHaveBeenCalled();
  });

  it("PROCESSES a fresh-timestamp message exactly once", async () => {
    const freshSec = Math.floor(Date.now() / 1000);
    const raw = waPayload({ phoneNumberId: pnId, from: "966502220002", waMessageId: uniq("wamid"), timestamp: String(freshSec) });
    const res = await postSigned(raw);
    expect(res.status).toBe(200);
    await drainAfterCallbacks();
    expect(chat.runChatTurn).toHaveBeenCalledTimes(1);
  });

  it("PROCESSES a message with NO timestamp field (absence is not rejection — cache + DB cover it)", async () => {
    const raw = waPayload({ phoneNumberId: pnId, from: "966502220003", waMessageId: uniq("wamid") });
    const res = await postSigned(raw);
    expect(res.status).toBe(200);
    await drainAfterCallbacks();
    expect(chat.runChatTurn).toHaveBeenCalledTimes(1);
  });

  it("REPLAY of the same signed bytes (same message id) is an idempotent no-op — 200, one turn total", async () => {
    const freshSec = Math.floor(Date.now() / 1000);
    const waMessageId = uniq("wamid");
    const raw = waPayload({ phoneNumberId: pnId, from: "966502220004", waMessageId, timestamp: String(freshSec) });

    const first = await postSigned(raw);
    expect(first.status).toBe(200);
    await drainAfterCallbacks();
    expect(chat.runChatTurn).toHaveBeenCalledTimes(1);

    // Identical redelivery — valid HMAC (same bytes), inside the tolerance
    // window, seen-cache hit → cheap no-op.
    const second = await postSigned(raw);
    expect(second.status).toBe(200);
    await expect(jsonOf(second)).resolves.toEqual({ received: true });
    await drainAfterCallbacks();
    expect(chat.runChatTurn).toHaveBeenCalledTimes(1); // NOT 2
  });

  it("CACHE-MISS replay is still safe — the DB providerMessageId dedupe is the absolute backstop", async () => {
    // Simulate the cache being empty for a message that WAS already persisted
    // (cache eviction / process restart): reset the seen-cache, pre-insert a
    // message row carrying the provider id, then deliver it. The route's DB
    // dupe check must skip it — no second turn.
    const org = (await db.channelConnection.findFirst({ where: { phoneNumberId: pnId } }))!;
    const conv = await db.conversation.create({
      data: { orgId: org.orgId, agentId: (await db.agent.findFirst({ where: { orgId: org.orgId } }))!.id, channel: "WHATSAPP", status: "AI_HANDLING", handlingMode: "AI" },
    });
    const waMessageId = uniq("wamid");
    await db.message.create({
      data: { conversationId: conv.id, orgId: org.orgId, senderType: "VISITOR", content: "مرحبا", deliveryStatus: "SENT", providerMessageId: waMessageId },
    });
    resetReplayCacheForTests(); // evict anything the claim cache might hold

    const freshSec = Math.floor(Date.now() / 1000);
    const raw = waPayload({ phoneNumberId: pnId, from: "966502220005", waMessageId, timestamp: String(freshSec) });
    const res = await postSigned(raw);
    expect(res.status).toBe(200);
    await drainAfterCallbacks();
    expect(chat.runChatTurn).not.toHaveBeenCalled();
  });
});

describe("webhook-replay helpers — unit-pinned boundaries (ISSUE-012)", () => {
  it("isStaleWaTimestamp: undefined/non-numeric/future are NOT stale; old is stale", () => {
    const now = Math.floor(Date.now() / 1000);
    expect(isStaleWaTimestamp(undefined)).toBe(false);
    expect(isStaleWaTimestamp("not-a-number")).toBe(false);
    expect(isStaleWaTimestamp("0")).toBe(false);
    expect(isStaleWaTimestamp(String(now + 120))).toBe(false); // sender clock skew passes
    expect(isStaleWaTimestamp(String(now - 10))).toBe(false); // inside tolerance
    expect(isStaleWaTimestamp(String(now - REPLAY_WINDOW_SEC - 1))).toBe(true);
  });

  it("markReplaySeen: first claim wins, duplicate within TTL loses, reset clears", () => {
    const id = uniq("claim");
    expect(markReplaySeen(id)).toBe(false);
    expect(markReplaySeen(id)).toBe(true);
    resetReplayCacheForTests();
    expect(markReplaySeen(id)).toBe(false);
  });
});
