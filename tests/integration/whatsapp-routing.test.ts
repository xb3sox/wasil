import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { POST as whatsappPOST } from "@/app/api/webhooks/whatsapp/route";
import { WHATSAPP_APP_SECRET } from "@/lib/server/config";
import { db } from "@/lib/db";
import { buildRequest, callRoute, jsonOf, seedAgent, seedOrg, uniq } from "./helpers";
import { runWorkerTick } from "@/lib/server/jobs/worker";

/**
 * ISSUE-031 integration suite — WhatsApp inbound TENANT ROUTING.
 * ISSUE-126: AI turns are durable jobs now — the drained after() callbacks
 * became worker ticks (runWorkerTick executes the enqueued chat.turn jobs
 * FIFO; the mocked chat-engine module is what the job handler sees).
 * Pins webhooks/whatsapp/route.ts:138-150: the tenant is resolved ONLY via
 * the promoted, indexed `phoneNumberId` column. The route's own comment
 * (route.ts:139-143) records the historical bug class: a "newest connection"
 * fallback delivered signed payloads to whichever org connected last. These
 * tests make any regression of that fallback fail loudly:
 *  - a signed payload WITH a known phone_number_id routes to exactly the
 *    org that owns it (contact created under that org, turn carries its orgId);
 *  - a payload WITHOUT phone_number_id is skipped entirely (unroutable);
 *  - a payload with an UNKNOWN phone_number_id is skipped — never routed to
 *    any org ("Present-but-unmatched ids also skip: never route another
 *    org's messages").
 * Chat engine + conversation resolution are mocked at the module boundary
 * (ISSUE-031 constraint: AI calls never exercised); signature verification,
 * idempotency, tenant lookup and contact continuity all run REAL.
 * Secrets come from tests/setup/env.ts — the HMAC gate is CONFIGURED here.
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

function waPayload(opts: { phoneNumberId?: string; from: string; waMessageId: string }) {
  return JSON.stringify({
    entry: [
      {
        changes: [
          {
            value: {
              // metadata omitted entirely when phoneNumberId is undefined
              ...(opts.phoneNumberId !== undefined ? { metadata: { phone_number_id: opts.phoneNumberId } } : {}),
              contacts: [{ wa_id: opts.from, profile: { name: "سارة" } }],
              messages: [{ from: opts.from, id: opts.waMessageId, type: "text", text: { body: "السلام عليكم" } }],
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

describe("WhatsApp webhook — tenant routing via phone_number_id (webhooks/whatsapp/route.ts:138-150)", () => {
  it("routes each signed message to the org that OWNS the phone_number_id — never another org", async () => {
    const orgA = await seedOrg();
    const orgB = await seedOrg();
    await seedAgent(orgA.id); // ACTIVE agent per org — the routing target
    await seedAgent(orgB.id);
    const pnA = uniq("pn_a");
    const pnB = uniq("pn_b");
    await db.channelConnection.create({
      data: { orgId: orgA.id, channelType: "WHATSAPP", status: "CONNECTED", phoneNumberId: pnA },
    });
    await db.channelConnection.create({
      data: { orgId: orgB.id, channelType: "WHATSAPP", status: "CONNECTED", phoneNumberId: pnB },
    });

    // Org A's phone → a turn for org A; org B's phone → a turn for org B.
    const resA = await postSigned(waPayload({ phoneNumberId: pnA, from: "966501110001", waMessageId: uniq("wamid") }));
    expect(resA.status).toBe(200);
    await expect(jsonOf(resA)).resolves.toEqual({ received: true });
    const resB = await postSigned(waPayload({ phoneNumberId: pnB, from: "966501110002", waMessageId: uniq("wamid") }));
    expect(resB.status).toBe(200);

    await runWorkerTick(); // executes the enqueued chat.turn jobs, payload order kept

    expect(chat.runChatTurn).toHaveBeenCalledTimes(2);
    const turnA = chat.runChatTurn.mock.calls[0][0] as { orgId: string; channel: string; contactId: string };
    const turnB = chat.runChatTurn.mock.calls[1][0] as { orgId: string };
    expect(turnA.orgId).toBe(orgA.id);
    expect(turnA.channel).toBe("WHATSAPP");
    expect(turnB.orgId).toBe(orgB.id);

    // Contact continuity lands on the OWNING org only — zero cross-tenant rows.
    expect(await db.contact.findFirst({ where: { orgId: orgA.id, phone: "+966501110001" } })).not.toBeNull();
    expect(await db.contact.findFirst({ where: { orgId: orgB.id, phone: "+966501110002" } })).not.toBeNull();
    expect(await db.contact.count({ where: { orgId: orgA.id, phone: "+966501110002" } })).toBe(0);
    expect(await db.contact.count({ where: { orgId: orgB.id, phone: "+966501110001" } })).toBe(0);
  });

  it("a payload WITHOUT phone_number_id is unroutable — skipped, no rows, no turns", async () => {
    const org = await seedOrg();
    await seedAgent(org.id);
    await db.channelConnection.create({
      data: { orgId: org.id, channelType: "WHATSAPP", status: "CONNECTED", phoneNumberId: uniq("pn") },
    });

    const res = await postSigned(waPayload({ from: "966501110003", waMessageId: uniq("wamid") }));
    expect(res.status).toBe(200);
    await expect(jsonOf(res)).resolves.toEqual({ received: true });
    await runWorkerTick();

    // If the explicit-skip (route.ts:145) regressed into any fallback, a turn
    // would fire here — the historical misrouting bug.
    expect(chat.runChatTurn).not.toHaveBeenCalled();
    expect(await db.contact.count({ where: { phone: "+966501110003" } })).toBe(0);
  });

  it("a payload with an UNKNOWN phone_number_id is skipped — never routed to any org", async () => {
    const orgA = await seedOrg();
    const orgB = await seedOrg();
    await seedAgent(orgA.id);
    await seedAgent(orgB.id);
    await db.channelConnection.create({
      data: { orgId: orgA.id, channelType: "WHATSAPP", status: "CONNECTED", phoneNumberId: uniq("pn_a") },
    });
    await db.channelConnection.create({
      data: { orgId: orgB.id, channelType: "WHATSAPP", status: "CONNECTED", phoneNumberId: uniq("pn_b") },
    });

    const res = await postSigned(waPayload({ phoneNumberId: uniq("pn_unknown"), from: "966501110004", waMessageId: uniq("wamid") }));
    expect(res.status).toBe(200);
    await runWorkerTick();

    expect(chat.runChatTurn).not.toHaveBeenCalled();
    expect(await db.contact.count({ where: { phone: "+966501110004" } })).toBe(0);
  });
});
