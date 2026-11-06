import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as widgetMessagePOST } from "@/app/api/widget/[publicId]/message/route";
import { db } from "@/lib/db";
import { hashToken, newToken } from "@/lib/server/auth";
import { PLANS } from "@/lib/plans";
import {
  buildRequest,
  callRoute,
  jsonOf,
  seedAgent,
  seedConversation,
  seedOrg,
  uniq,
  uniqueIp,
} from "./helpers";

/**
 * ISSUE-031 integration suite — the widget message route (the platform's
 * core PUBLIC write path). The chat engine is mocked at the module boundary
 * (ISSUE-031 constraint: AI calls are never exercised — the z-ai stub would
 * fail loudly anyway); everything BEFORE the engine runs REAL against the
 * throwaway DB:
 *  - widget/[publicId]/message/route.ts:117-122 — a supplied conversationId is
 *    honored ONLY when id + orgId + agentId + channel=WIDGET +
 *    sessionTokenHash all match hashToken(presented token). WhatsApp threads
 *    (null sessionTokenHash) can never be claimed — without the channel/hash
 *    filters the hash match would be vacuous and a public caller could
 *    hijack any thread by id.
 *  - route.ts:129 — fallback-create: when the gate rejects, the presented
 *    token flows to the engine for a NEW thread — the existing thread's
 *    capability is never re-bound (mirror of the session-route echo pin).
 *  - route.ts:89-98 — monthly plan quota → e2e 429 QUOTA_EXCEEDED that must
 *    still carry the widget CORS headers (route.ts:51-52 — cross-site
 *    customers could never read a bare 429).
 */

const chat = vi.hoisted(() => ({
  runChatTurn: vi.fn(),
  sseStream: vi.fn(() => ""),
}));
vi.mock("@/lib/server/chat-engine", () => chat);

interface CapturedTurn {
  orgId: string;
  agentId: string;
  conversationId: string | null;
  visitorId: string;
  sessionToken: string | null;
  channel: string;
  message: string;
}

function singleTurn(): CapturedTurn {
  expect(chat.runChatTurn).toHaveBeenCalledTimes(1);
  return chat.runChatTurn.mock.calls[0][0] as CapturedTurn;
}

beforeEach(() => {
  chat.runChatTurn.mockReset();
  chat.runChatTurn.mockImplementation(() => (async function* () {})());
});

async function seedChatUsage(orgId: string, units: number) {
  await db.usageRecord.create({
    data: { orgId, agentId: null, operation: "CHAT", billableUnits: units, inputTokens: 0, outputTokens: 0, providerCost: 0 },
  });
}

describe("widget message — monthly plan quota is enforced e2e (route.ts:89-98)", () => {
  it("an org at its plan cap → 429 QUOTA_EXCEEDED with CORS headers, engine never called", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const agent = await seedAgent(org.id);
    await seedChatUsage(org.id, PLANS.TRIAL.messagesPerMonth);

    const res = await callRoute(
      widgetMessagePOST,
      buildRequest(`/api/widget/${agent.publicId}/message`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": uniqueIp(),
          origin: "https://customer.example",
        },
        body: JSON.stringify({ visitorId: uniq("visitor"), sessionToken: newToken(), message: "مرحبا" }),
      }),
      { params: { publicId: agent.publicId } },
    );

    expect(res.status).toBe(429);
    const body = await jsonOf<{ code: string }>(res);
    expect(body.code).toBe("QUOTA_EXCEEDED");
    // The 429 must be readable by the cross-site widget (route.ts:51-52).
    expect(res.headers.get("access-control-allow-origin")).toBe("https://customer.example");
    expect(chat.runChatTurn).not.toHaveBeenCalled();
  });
});

describe("widget message — conversation ownership gate (route.ts:117-122)", () => {
  it("a WRONG capability never attaches to the existing thread — fallback-create instead", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id);
    const realToken = newToken();
    const visitorId = uniq("visitor");
    const conv = await seedConversation(org.id, agent.id, hashToken(realToken), visitorId);
    const wrong = newToken();

    const res = await callRoute(
      widgetMessagePOST,
      buildRequest(`/api/widget/${agent.publicId}/message`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
        body: JSON.stringify({ visitorId, conversationId: conv.id, sessionToken: wrong, message: "مرحبا" }),
      }),
      { params: { publicId: agent.publicId } },
    );

    expect(res.status).toBe(200);
    const turn = singleTurn();
    expect(turn.conversationId).toBeNull(); // gate rejected the claimed thread
    expect(turn.sessionToken).toBe(wrong); // route.ts:129 — new capability for a fresh thread
    // The original thread's binding is untouched — never re-issued.
    const original = await db.conversation.findUnique({ where: { id: conv.id } });
    expect(original?.sessionTokenHash).toBe(hashToken(realToken));
  });

  it("the CORRECT capability pair resumes the same thread (sessionToken null in the turn)", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id);
    const token = newToken();
    const visitorId = uniq("visitor");
    const conv = await seedConversation(org.id, agent.id, hashToken(token), visitorId);

    const res = await callRoute(
      widgetMessagePOST,
      buildRequest(`/api/widget/${agent.publicId}/message`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
        body: JSON.stringify({ visitorId, conversationId: conv.id, sessionToken: token, message: "مرحبا" }),
      }),
      { params: { publicId: agent.publicId } },
    );

    expect(res.status).toBe(200);
    const turn = singleTurn();
    expect(turn.conversationId).toBe(conv.id);
    expect(turn.sessionToken).toBeNull(); // route.ts:129 — capability already verified
  });

  it("a WHATSAPP thread (null sessionTokenHash) can never be claimed by a widget caller", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id);
    // WhatsApp threads carry sessionTokenHash: null — if the channel/hash
    // filters were dropped from the findFirst (route.ts:118-119), the hash
    // equality would be vacuously satisfiable and this claim would succeed.
    const waConv = await db.conversation.create({
      data: { orgId: org.id, agentId: agent.id, channel: "WHATSAPP", status: "AI_HANDLING", handlingMode: "AI", sessionTokenHash: null, visitorId: null },
    });

    const res = await callRoute(
      widgetMessagePOST,
      buildRequest(`/api/widget/${agent.publicId}/message`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
        body: JSON.stringify({ visitorId: uniq("visitor"), conversationId: waConv.id, sessionToken: newToken(), message: "مرحبا" }),
      }),
      { params: { publicId: agent.publicId } },
    );

    expect(res.status).toBe(200);
    const turn = singleTurn();
    expect(turn.conversationId).toBeNull();
  });

  it("a conversation of a DIFFERENT agent (same org) is out of reach — agentId is bound", async () => {
    const org = await seedOrg();
    const agent1 = await seedAgent(org.id);
    const agent2 = await seedAgent(org.id);
    const token = newToken();
    const visitorId = uniq("visitor");
    const conv2 = await seedConversation(org.id, agent2.id, hashToken(token), visitorId);

    const res = await callRoute(
      widgetMessagePOST,
      buildRequest(`/api/widget/${agent1.publicId}/message`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
        body: JSON.stringify({ visitorId, conversationId: conv2.id, sessionToken: token, message: "مرحبا" }),
      }),
      { params: { publicId: agent1.publicId } },
    );

    expect(res.status).toBe(200);
    const turn = singleTurn();
    expect(turn.conversationId).toBeNull();
    expect(turn.agentId).toBe(agent1.id);
  });

  it("visitorId mismatch is rejected even with the correct token (defense-in-depth, route.ts:121)", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id);
    const token = newToken();
    const conv = await seedConversation(org.id, agent.id, hashToken(token), "other_visitor_1");

    const res = await callRoute(
      widgetMessagePOST,
      buildRequest(`/api/widget/${agent.publicId}/message`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
        body: JSON.stringify({ visitorId: uniq("visitor"), conversationId: conv.id, sessionToken: token, message: "مرحبا" }),
      }),
      { params: { publicId: agent.publicId } },
    );

    expect(res.status).toBe(200);
    expect(singleTurn().conversationId).toBeNull();
  });
});
