import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { POST as whatsappPOST } from "@/app/api/webhooks/whatsapp/route";
import { POST as resolvePOST } from "@/app/api/conversations/[id]/resolve/route";
import { POST as readPOST } from "@/app/api/conversations/[id]/read/route";
import { POST as widgetMessagePOST } from "@/app/api/widget/[publicId]/message/route";
import { WHATSAPP_APP_SECRET } from "@/lib/server/config";
import { db } from "@/lib/db";
import { hashToken, newToken } from "@/lib/server/auth";
import { genPublicId } from "@/lib/server/agent-utils";
import { CSAT_PROMPT_TEXT, CSAT_THANKS_TEXT } from "@/lib/server/csat";
import { formatUnreadCount } from "@/components/app/inbox/inbox-list-pane";
import { runWorkerTick } from "@/lib/server/jobs/worker";
import {
  authHeaders,
  buildRequest,
  callRoute,
  jsonOf,
  seedAgent,
  seedConversation,
  seedMembership,
  seedOrg,
  seedSessionFor,
  seedUser,
  uniq,
  uniqueIp,
} from "./helpers";

/**
 * ISSUE-127 C3 (2026-11-22) integration suite — in-thread CSAT prompt
 * (WhatsApp + widget parity) + unread badges (chatcn 99+ pattern).
 *
 * CSAT state machine (lib/server/csat.ts — the prompt row's meta IS the flag,
 * no schema change):
 *  - resolve route: a WHATSAPP* thread TRANSITIONING to RESOLVED sends ONE
 *    localized 👍/👎 prompt (SYSTEM row, meta { csat: "PENDING" }); a
 *    re-resolve (no transition) and WIDGET/PLAYGROUND threads never prompt;
 *  - WhatsApp webhook: the next inbound consumes the prompt — a bare 👍/👎
 *    (isValidEmoji + EXACT match) captures UP/DOWN on the last AI reply
 *    (Message.rating, the widget rate route pattern), thanks the customer,
 *    skips the AI turn and increments unread; any other reply just clears
 *    the pending state and flows through normal turn handling.
 *
 * Unread: widget message + WhatsApp webhook increment Conversation.unreadCount
 * atomically; POST /api/conversations/[id]/read (canAgent) zeroes it. The 99+
 * cap is client render (formatUnreadCount, unit-checked here).
 *
 * ISSUE-031 constraint: the chat engine is mocked at the module boundary (AI
 * calls are never exercised); resolveWhatsAppConversation mirrors the real
 * helper so the unread increments land on REAL rows and every assertion reads
 * the throwaway DB.
 */

const chat = vi.hoisted(() => ({
  runChatTurn: vi.fn(),
  sseStream: vi.fn(() => ""),
  resolveWhatsAppConversation: vi.fn(),
}));
vi.mock("@/lib/server/chat-engine", () => chat);

/** Engine turns scoped to ONE org — leftover queued jobs from other tests in
 *  this file can never pollute the count (every test seeds a fresh org). */
function turnCallsFor(orgId: string): number {
  return chat.runChatTurn.mock.calls.filter((c) => (c[0] as { orgId: string }).orgId === orgId).length;
}

beforeEach(() => {
  chat.runChatTurn.mockReset();
  chat.runChatTurn.mockImplementation(() => (async function* () {})());
  chat.sseStream.mockReset();
  chat.sseStream.mockImplementation(() => "");
  chat.resolveWhatsAppConversation.mockReset();
  // Mirrors the real whatsapp-thread.ts helper: newest still-open thread for
  // the contact+channel, else create one — so increments hit a REAL row.
  chat.resolveWhatsAppConversation.mockImplementation(
    async (p: { orgId: string; agentId: string; contactId: string; channel: string }) => {
      const open = await db.conversation.findFirst({
        where: { orgId: p.orgId, contactId: p.contactId, channel: p.channel, status: { not: "RESOLVED" } },
        orderBy: { lastMessageAt: "desc" },
        select: { id: true },
      });
      if (open) return open.id;
      const created = await db.conversation.create({
        data: { orgId: p.orgId, agentId: p.agentId, contactId: p.contactId, channel: p.channel, status: "AI_HANDLING", handlingMode: "AI" },
      });
      return created.id;
    },
  );
});

// ── shared seed helpers ─────────────────────────────────────────────────────

/** Dashboard actor (org + member + real session cookie). */
async function staffActor(role = "SUPPORT_AGENT") {
  const org = await seedOrg({ plan: "BUSINESS" });
  const user = await seedUser();
  await seedMembership(user.id, org.id, role);
  const token = await seedSessionFor(user.id);
  return { org, user, token };
}

let waSeq = 0;
/** Unique digits-only WhatsApp sender number (the webhook normalizes to +E.164). */
function waFrom(): string {
  return `9665${String(Date.now()).slice(-7)}${String(waSeq++).padStart(3, "0")}`;
}

/** Contact + WHATSAPP thread + AR visitor turn + AI reply (rating null). */
async function seedWhatsAppThread(orgId: string, agentId: string) {
  const from = waFrom();
  const contact = await db.contact.create({ data: { orgId, phone: `+${from}`, channel: "WHATSAPP" } });
  const conv = await db.conversation.create({
    data: { orgId, agentId, contactId: contact.id, channel: "WHATSAPP", status: "AI_HANDLING", handlingMode: "AI" },
  });
  await db.message.create({
    data: { conversationId: conv.id, orgId, senderType: "VISITOR", content: "السلام عليكم، كم سعر التوصيل؟" },
  });
  const ai = await db.message.create({
    data: { conversationId: conv.id, orgId, senderType: "AI", content: "التوصيل داخل الرياض 25 ريال." },
  });
  return { from, contact, conv, ai };
}

async function resolveAs(token: string, orgId: string, convId: string): Promise<Response> {
  return callRoute(
    resolvePOST,
    buildRequest(`/api/conversations/${convId}/resolve`, { method: "POST" }),
    { scopeHeaders: authHeaders(token, orgId, uniqueIp()), params: { id: convId } },
  );
}

const signedHeaders = (raw: string) => ({
  "content-type": "application/json",
  "x-hub-signature-256": `sha256=${createHmac("sha256", WHATSAPP_APP_SECRET).update(raw).digest("hex")}`,
});

function waPayload(opts: { phoneNumberId: string; from: string; waMessageId: string; text: string }) {
  return JSON.stringify({
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: opts.phoneNumberId },
              contacts: [{ wa_id: opts.from, profile: { name: "سارة" } }],
              messages: [{ from: opts.from, id: opts.waMessageId, type: "text", text: { body: opts.text } }],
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

function metaOf(meta: string | null): Record<string, unknown> {
  return JSON.parse(meta ?? "{}") as Record<string, unknown>;
}

// ── 1. resolve → CSAT prompt ────────────────────────────────────────────────

describe("CSAT prompt — resolve transition (conversations/[id]/resolve)", () => {
  it("sends ONE localized AR prompt when a WHATSAPP thread transitions to RESOLVED; a re-resolve never re-prompts", async () => {
    const { org, token } = await staffActor();
    const agent = await seedAgent(org.id);
    const { conv, ai } = await seedWhatsAppThread(org.id, agent.id);

    const res = await resolveAs(token, org.id, conv.id);
    expect(res.status).toBe(200);
    const body = await jsonOf<{ status: string; unreadCount: number }>(res);
    expect(body.status).toBe("RESOLVED");
    expect(body.unreadCount).toBe(0); // DTO exposes the badge counter (serialize)

    const prompts = await db.message.findMany({ where: { conversationId: conv.id, senderType: "SYSTEM" } });
    expect(prompts).toHaveLength(1);
    expect(prompts[0].content).toBe(CSAT_PROMPT_TEXT[0]); // AR — last visitor message is Arabic
    expect(metaOf(prompts[0].meta)).toMatchObject({ csat: "PENDING", csatLang: "ar" });
    expect((await db.message.findUnique({ where: { id: ai.id } }))?.rating).toBeNull();

    // Re-resolve is NOT a transition — still exactly one prompt.
    const again = await resolveAs(token, org.id, conv.id);
    expect(again.status).toBe(200);
    expect(await db.message.count({ where: { conversationId: conv.id, senderType: "SYSTEM" } })).toBe(1);
  });

  it("an EN conversation gets the EN prompt (detectLanguage of the last visitor message)", async () => {
    const { org, token } = await staffActor();
    const agent = await seedAgent(org.id);
    const contact = await db.contact.create({ data: { orgId: org.id, phone: `+${waFrom()}`, channel: "WHATSAPP" } });
    const conv = await db.conversation.create({
      data: { orgId: org.id, agentId: agent.id, contactId: contact.id, channel: "WHATSAPP", status: "AI_HANDLING", handlingMode: "AI" },
    });
    await db.message.create({
      data: { conversationId: conv.id, orgId: org.id, senderType: "VISITOR", content: "How much is delivery to Jeddah?" },
    });

    expect((await resolveAs(token, org.id, conv.id)).status).toBe(200);
    const prompt = await db.message.findFirst({ where: { conversationId: conv.id, senderType: "SYSTEM" } });
    expect(prompt?.content).toBe(CSAT_PROMPT_TEXT[1]);
    expect(metaOf(prompt?.meta ?? null)).toMatchObject({ csat: "PENDING", csatLang: "en" });
  });

  it("a thread with no visitor text falls back to the agent's defaultLanguage", async () => {
    const { org, token } = await staffActor();
    const agent = await db.agent.create({
      data: { orgId: org.id, name: uniq("Agent"), publicId: genPublicId(), defaultLanguage: "en" },
    });
    const contact = await db.contact.create({ data: { orgId: org.id, phone: `+${waFrom()}`, channel: "WHATSAPP" } });
    const conv = await db.conversation.create({
      data: { orgId: org.id, agentId: agent.id, contactId: contact.id, channel: "WHATSAPP", status: "AI_HANDLING", handlingMode: "AI" },
    });

    expect((await resolveAs(token, org.id, conv.id)).status).toBe(200);
    const prompt = await db.message.findFirst({ where: { conversationId: conv.id, senderType: "SYSTEM" } });
    expect(prompt?.content).toBe(CSAT_PROMPT_TEXT[1]);
  });

  it("WHATSAPP_SIM prompts (the WHATSAPP* family) — WIDGET and PLAYGROUND never do", async () => {
    const { org, token } = await staffActor();
    const agent = await seedAgent(org.id);
    const contact = await db.contact.create({ data: { orgId: org.id, phone: `+${waFrom()}`, channel: "WHATSAPP" } });
    const simConv = await db.conversation.create({
      data: { orgId: org.id, agentId: agent.id, contactId: contact.id, channel: "WHATSAPP_SIM", status: "AI_HANDLING", handlingMode: "AI" },
    });
    const widgetConv = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));
    const pgConv = await db.conversation.create({
      data: { orgId: org.id, agentId: agent.id, channel: "PLAYGROUND", visitorId: uniq("visitor"), status: "AI_HANDLING", handlingMode: "AI" },
    });

    expect((await resolveAs(token, org.id, simConv.id)).status).toBe(200);
    expect((await resolveAs(token, org.id, widgetConv.id)).status).toBe(200);
    expect((await resolveAs(token, org.id, pgConv.id)).status).toBe(200);

    expect(await db.message.count({ where: { conversationId: simConv.id, senderType: "SYSTEM" } })).toBe(1);
    expect(await db.message.count({ where: { conversationId: widgetConv.id, senderType: "SYSTEM" } })).toBe(0);
    expect(await db.message.count({ where: { conversationId: pgConv.id, senderType: "SYSTEM" } })).toBe(0);
  });
});

// ── 2. webhook → CSAT capture ───────────────────────────────────────────────

describe("CSAT capture — WhatsApp webhook inbound", () => {
  async function seedPromptScenario() {
    const { org, token } = await staffActor();
    const agent = await seedAgent(org.id);
    const { from, contact, conv, ai } = await seedWhatsAppThread(org.id, agent.id);
    const phoneNumberId = uniq("pn");
    await db.channelConnection.create({
      data: { orgId: org.id, channelType: "WHATSAPP", status: "CONNECTED", phoneNumberId },
    });
    expect((await resolveAs(token, org.id, conv.id)).status).toBe(200);
    return { org, token, agent, from, contact, conv, ai, phoneNumberId };
  }

  it("bare 👍 captures UP on the last AI reply + thank-you + no AI turn + unread 1 (thread stays RESOLVED)", async () => {
    const s = await seedPromptScenario();
    const wamid = uniq("wamid");

    const res = await postSigned(waPayload({ phoneNumberId: s.phoneNumberId, from: s.from, waMessageId: wamid, text: "👍" }));
    expect(res.status).toBe(200);
    await runWorkerTick();

    expect(turnCallsFor(s.org.id)).toBe(0); // a rating is not a conversation turn

    const emojiRow = await db.message.findFirst({ where: { providerMessageId: wamid } });
    expect(emojiRow).toMatchObject({ conversationId: s.conv.id, senderType: "VISITOR", content: "👍" });
    expect(metaOf(emojiRow?.meta ?? null)).toEqual({ csatRating: "UP" });

    expect((await db.message.findUnique({ where: { id: s.ai.id } }))?.rating).toBe("UP");

    const prompt = await db.message.findFirst({
      where: { conversationId: s.conv.id, senderType: "SYSTEM", content: CSAT_PROMPT_TEXT[0] },
    });
    expect(metaOf(prompt?.meta ?? null)).toMatchObject({ csat: "CAPTURED", csatLang: "ar" });
    expect(await db.message.count({ where: { conversationId: s.conv.id, content: CSAT_THANKS_TEXT[0] } })).toBe(1);

    const fresh = await db.conversation.findUnique({ where: { id: s.conv.id } });
    expect(fresh?.unreadCount).toBe(1); // the rating is inbound the staff has not read
    expect(fresh?.status).toBe("RESOLVED"); // a rating does not reopen the thread
  });

  it("bare 👎 captures DOWN", async () => {
    const s = await seedPromptScenario();
    const res = await postSigned(waPayload({ phoneNumberId: s.phoneNumberId, from: s.from, waMessageId: uniq("wamid"), text: "👎" }));
    expect(res.status).toBe(200);
    await runWorkerTick();

    expect((await db.message.findUnique({ where: { id: s.ai.id } }))?.rating).toBe("DOWN");
    const emojiRow = await db.message.findFirst({ where: { conversationId: s.conv.id, senderType: "VISITOR", content: "👎" } });
    expect(metaOf(emojiRow?.meta ?? null)).toEqual({ csatRating: "DOWN" });
    expect(turnCallsFor(s.org.id)).toBe(0);
  });

  it("a second 👍 after the capture is an ORDINARY message — no re-prompt, no second thanks, turn enqueued", async () => {
    const s = await seedPromptScenario();
    await postSigned(waPayload({ phoneNumberId: s.phoneNumberId, from: s.from, waMessageId: uniq("wamid"), text: "👍" }));
    await runWorkerTick();

    const res = await postSigned(waPayload({ phoneNumberId: s.phoneNumberId, from: s.from, waMessageId: uniq("wamid"), text: "👍" }));
    expect(res.status).toBe(200);
    await runWorkerTick();

    expect(turnCallsFor(s.org.id)).toBe(1); // prompt consumed → normal handling
    expect(await db.message.count({ where: { conversationId: s.conv.id, content: CSAT_THANKS_TEXT[0] } })).toBe(1);
    expect((await db.message.findUnique({ where: { id: s.ai.id } }))?.rating).toBe("UP"); // unchanged
  });

  it("a non-emoji reply clears the prompt (ANSWERED) with NO rating, no thanks — normal turn handling", async () => {
    const s = await seedPromptScenario();
    const res = await postSigned(waPayload({ phoneNumberId: s.phoneNumberId, from: s.from, waMessageId: uniq("wamid"), text: "شكرًا جزيلًا" }));
    expect(res.status).toBe(200);
    await runWorkerTick();

    const prompt = await db.message.findFirst({
      where: { conversationId: s.conv.id, senderType: "SYSTEM", content: CSAT_PROMPT_TEXT[0] },
    });
    expect(metaOf(prompt?.meta ?? null)).toMatchObject({ csat: "ANSWERED" });
    expect((await db.message.findUnique({ where: { id: s.ai.id } }))?.rating).toBeNull();
    expect(await db.message.count({ where: { conversationId: s.conv.id, senderType: "SYSTEM", content: CSAT_THANKS_TEXT[0] } })).toBe(0);
    expect(turnCallsFor(s.org.id)).toBe(1);

    // Unread incremented on the thread the turn landed on (the RESOLVED thread
    // is skipped by thread resolution → fresh thread for the re-engagement).
    const open = await db.conversation.findFirst({
      where: { orgId: s.org.id, contactId: s.contact.id, status: { not: "RESOLVED" } },
    });
    expect(open?.unreadCount).toBe(1);
  });

  it("skin-toned thumbs are NOT bare 👍/👎 (isValidEmoji + exact match) — normal handling, no rating", async () => {
    const s = await seedPromptScenario();
    const res = await postSigned(waPayload({ phoneNumberId: s.phoneNumberId, from: s.from, waMessageId: uniq("wamid"), text: "👍🏽" }));
    expect(res.status).toBe(200);
    await runWorkerTick();

    expect((await db.message.findUnique({ where: { id: s.ai.id } }))?.rating).toBeNull();
    expect(turnCallsFor(s.org.id)).toBe(1);
    const prompt = await db.message.findFirst({
      where: { conversationId: s.conv.id, senderType: "SYSTEM", content: CSAT_PROMPT_TEXT[0] },
    });
    expect(metaOf(prompt?.meta ?? null)).toMatchObject({ csat: "ANSWERED" });
  });

  it("an inbound with NO pending prompt just increments unread (plain webhook path)", async () => {
    const { org } = await staffActor();
    const agent = await seedAgent(org.id);
    const { from, conv } = await seedWhatsAppThread(org.id, agent.id);
    const phoneNumberId = uniq("pn");
    await db.channelConnection.create({
      data: { orgId: org.id, channelType: "WHATSAPP", status: "CONNECTED", phoneNumberId },
    });

    const r1 = await postSigned(waPayload({ phoneNumberId, from, waMessageId: uniq("wamid"), text: "السلام عليكم" }));
    expect(r1.status).toBe(200);
    await runWorkerTick();
    const r2 = await postSigned(waPayload({ phoneNumberId, from, waMessageId: uniq("wamid"), text: "هل وصل طلبي؟" }));
    expect(r2.status).toBe(200);
    await runWorkerTick();

    expect(turnCallsFor(org.id)).toBe(2);
    expect((await db.conversation.findUnique({ where: { id: conv.id } }))?.unreadCount).toBe(2);
  });
});

// ── 3. unread — widget ingest + read endpoint ───────────────────────────────

describe("unread — widget message route increments on bound inbound", () => {
  it("two visitor messages on a bound thread → unreadCount 2", async () => {
    const org = await seedOrg({ plan: "BUSINESS" });
    const agent = await seedAgent(org.id);
    const tok = newToken();
    const visitorId = uniq("visitor");
    const conv = await seedConversation(org.id, agent.id, hashToken(tok), visitorId);

    const send = () =>
      callRoute(
        widgetMessagePOST,
        buildRequest(`/api/widget/${agent.publicId}/message`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
          body: JSON.stringify({ visitorId, conversationId: conv.id, sessionToken: tok, message: "مرحبا" }),
        }),
        { params: { publicId: agent.publicId } },
      );

    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    expect((await db.conversation.findUnique({ where: { id: conv.id } }))?.unreadCount).toBe(2);
  });
});

describe("POST /api/conversations/[id]/read — zeroes + guards", () => {
  it("zeroes the counter for an org member; idempotent at 0", async () => {
    const { org, token } = await staffActor();
    const agent = await seedAgent(org.id);
    const conv = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));
    await db.conversation.update({ where: { id: conv.id }, data: { unreadCount: 3 } });

    const res = await callRoute(
      readPOST,
      buildRequest(`/api/conversations/${conv.id}/read`, { method: "POST" }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res.status).toBe(200);
    await expect(jsonOf(res)).resolves.toEqual({ ok: true, unreadCount: 0 });
    expect((await db.conversation.findUnique({ where: { id: conv.id } }))?.unreadCount).toBe(0);

    // Already 0 → still a clean 200 (the DTO check skips the write).
    const again = await callRoute(
      readPOST,
      buildRequest(`/api/conversations/${conv.id}/read`, { method: "POST" }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(again.status).toBe(200);
  });

  it("401 without a session", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id);
    const conv = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));
    const res = await callRoute(
      readPOST,
      buildRequest(`/api/conversations/${conv.id}/read`, { method: "POST" }),
      { scopeHeaders: { "x-real-ip": uniqueIp() }, params: { id: conv.id } },
    );
    expect(res.status).toBe(401);
  });

  it("403 for a VIEWER (below the canAgent gate)", async () => {
    const { org, token } = await staffActor("VIEWER");
    const agent = await seedAgent(org.id);
    const conv = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));
    const res = await callRoute(
      readPOST,
      buildRequest(`/api/conversations/${conv.id}/read`, { method: "POST" }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res.status).toBe(403);
  });

  it("404 for another org's conversation — and their counter is untouched", async () => {
    const orgA = await seedOrg();
    const agentA = await seedAgent(orgA.id);
    const convA = await seedConversation(orgA.id, agentA.id, uniq("hash"), uniq("visitor"));
    await db.conversation.update({ where: { id: convA.id }, data: { unreadCount: 2 } });

    const { org: orgB, token: tokenB } = await staffActor();
    expect(orgB.id).not.toBe(orgA.id);
    const res = await callRoute(
      readPOST,
      buildRequest(`/api/conversations/${convA.id}/read`, { method: "POST" }),
      { scopeHeaders: authHeaders(tokenB, orgB.id, uniqueIp()), params: { id: convA.id } },
    );
    expect(res.status).toBe(404);
    expect((await db.conversation.findUnique({ where: { id: convA.id } }))?.unreadCount).toBe(2);
  });
});

// ── 4. client render — 99+ cap formatter ────────────────────────────────────

describe("formatUnreadCount — chatcn 99+ cap (client render)", () => {
  it.each([
    [1, "1"],
    [7, "7"],
    [42, "42"],
    [99, "99"],
    [100, "99+"],
    [132, "99+"],
    [0, "0"],
    [-3, "0"],
  ])("%i → %s", (n, expected) => {
    expect(formatUnreadCount(n)).toBe(expected);
  });

  it("non-finite input floors to 0 (defensive — the badge hides at 0)", () => {
    expect(formatUnreadCount(Number.NaN)).toBe("0");
    expect(formatUnreadCount(Number.POSITIVE_INFINITY)).toBe("0");
  });
});
