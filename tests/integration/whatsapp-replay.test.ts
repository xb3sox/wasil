import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { POST as whatsappPOST } from "@/app/api/webhooks/whatsapp/route";
import { WHATSAPP_APP_SECRET } from "@/lib/server/config";
import { db } from "@/lib/db";
import { buildRequest, callRoute, seedAgent, seedOrg, uniq } from "./helpers";
import { runWorkerTick } from "@/lib/server/jobs/worker";

/**
 * ISSUE-012 integration suite — WhatsApp webhook REPLAY TOLERANCE
 * (webhooks/whatsapp/route.ts + src/lib/server/webhook-replay.ts).
 * Pins:
 *  - a fresh timestamped envelope still ingests (control — no regression);
 *  - a STALE envelope (older than the 5-minute tolerance) is acked 200 but
 *    not acted on — no turn, no contact row (fail-safe, not fail-noisy);
 *  - a redelivered signed payload inside the window is a cheap no-op — the
 *    turn is enqueued exactly once (the seen-cache closes the in-flight
 *    drain race that providerMessageId alone cannot);
 *  - absent/garbage timestamps are NOT stale — cache + providerMessageId
 *    dedupe are the documented backstops.
 * Chat engine mocked at the module boundary (ISSUE-031 constraint: AI calls
 * never exercised); signature verification, tenant routing and the seen-cache
 * all run REAL. ISSUE-126: turns are durable jobs — the drain became a worker
 * tick (runWorkerTick executes the enqueued chat.turn jobs).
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

function waPayload(opts: {
  phoneNumberId: string;
  from: string;
  waMessageId: string;
  timestamp?: string;
}) {
  return JSON.stringify({
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: opts.phoneNumberId },
              contacts: [{ wa_id: opts.from, profile: { name: "سارة" } }],
              messages: [
                {
                  from: opts.from,
                  id: opts.waMessageId,
                  ...(opts.timestamp !== undefined ? { timestamp: opts.timestamp } : {}),
                  type: "text",
                  text: { body: "مرحبا" },
                },
              ],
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

beforeEach(() => {
  chat.runChatTurn.mockReset();
  chat.runChatTurn.mockImplementation(() => (async function* () {})());
  chat.resolveWhatsAppConversation.mockReset();
  chat.resolveWhatsAppConversation.mockResolvedValue(uniq("waconv"));
});

describe("WhatsApp webhook — replay tolerance (ISSUE-012, webhook-replay.ts)", () => {
  it("a FRESH timestamped envelope still ingests (control)", async () => {
    const org = await seedOrg();
    await seedAgent(org.id);
    const pn = uniq("pn");
    await db.channelConnection.create({
      data: { orgId: org.id, channelType: "WHATSAPP", status: "CONNECTED", phoneNumberId: pn },
    });

    const res = await postSigned(
      waPayload({
        phoneNumberId: pn,
        from: "966502000001",
        waMessageId: uniq("wamid"),
        timestamp: String(Math.floor(Date.now() / 1000)),
      }),
    );
    expect(res.status).toBe(200);
    await runWorkerTick();
    expect(chat.runChatTurn).toHaveBeenCalledTimes(1);
  });

  it("a STALE envelope (older than the tolerance) is acked 200 but NOT acted on", async () => {
    const org = await seedOrg();
    await seedAgent(org.id);
    const pn = uniq("pn");
    await db.channelConnection.create({
      data: { orgId: org.id, channelType: "WHATSAPP", status: "CONNECTED", phoneNumberId: pn },
    });

    const res = await postSigned(
      waPayload({
        phoneNumberId: pn,
        from: "966502000002",
        waMessageId: uniq("wamid"),
        timestamp: String(Math.floor(Date.now() / 1000) - 301),
      }),
    );
    expect(res.status).toBe(200);
    await runWorkerTick();

    expect(chat.runChatTurn).not.toHaveBeenCalled();
    // no state change — no contact continuity row for the stale sender
    expect(await db.contact.count({ where: { phone: "+966502000002" } })).toBe(0);
  });

  it("a REDELIVERED signed payload inside the window is a cheap no-op — enqueued once", async () => {
    const org = await seedOrg();
    await seedAgent(org.id);
    const pn = uniq("pn");
    await db.channelConnection.create({
      data: { orgId: org.id, channelType: "WHATSAPP", status: "CONNECTED", phoneNumberId: pn },
    });

    const raw = waPayload({
      phoneNumberId: pn,
      from: "966502000003",
      waMessageId: uniq("wamid"),
      timestamp: String(Math.floor(Date.now() / 1000)),
    });
    const res1 = await postSigned(raw); // first delivery — enqueues the turn, marks seen
    expect(res1.status).toBe(200);
    const res2 = await postSigned(raw); // redelivery — cache hit, skipped before any lookup
    expect(res2.status).toBe(200);
    await runWorkerTick();

    expect(chat.runChatTurn).toHaveBeenCalledTimes(1);
  });

  it("an ABSENT or unparseable timestamp is NOT stale — cache + DB dedupe are the backstops", async () => {
    const org = await seedOrg();
    await seedAgent(org.id);
    const pn = uniq("pn");
    await db.channelConnection.create({
      data: { orgId: org.id, channelType: "WHATSAPP", status: "CONNECTED", phoneNumberId: pn },
    });

    const absent = waPayload({ phoneNumberId: pn, from: "966502000004", waMessageId: uniq("wamid") });
    const garbage = waPayload({
      phoneNumberId: pn,
      from: "966502000004",
      waMessageId: uniq("wamid"),
      timestamp: "not-a-number",
    });
    const res = await postSigned(absent);
    expect(res.status).toBe(200);
    const res2 = await postSigned(garbage);
    expect(res2.status).toBe(200);
    await runWorkerTick();

    expect(chat.runChatTurn).toHaveBeenCalledTimes(2);
  });
});
