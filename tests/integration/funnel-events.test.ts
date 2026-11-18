import { describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { hashToken, newToken } from "@/lib/server/auth";
import { POST as registerPOST } from "@/app/api/auth/register/route";
import { POST as publishPOST } from "@/app/api/agents/[id]/publish/route";
import { POST as takeoverPOST } from "@/app/api/conversations/[id]/takeover/route";
import { POST as resolvePOST } from "@/app/api/conversations/[id]/resolve/route";
import { POST as sessionPOST } from "@/app/api/widget/[publicId]/session/route";
import { POST as knowledgeTextPOST } from "@/app/api/knowledge/text/route";
import { POST as subscribePOST } from "@/app/api/billing/subscribe/route";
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

// The suite env pins a dummy STRIPE_SECRET_KEY (webhook-signature tests need
// it), which makes getStripe() non-null and pushes subscribe down the LIVE
// checkout path (503 — no per-plan price). This pin is about the SANDBOX
// apply path, so the billing client is mocked off for this file only.
vi.mock("@/lib/server/billing", () => ({
  getStripe: () => null,
  getOrCreateCustomer: vi.fn(),
  createCheckoutSession: vi.fn(),
  stripePriceIdForPlan: () => null,
}));

/**
 * ISSUE-110 phase 7 — funnel event instrumentation pin. Every product-journey
 * step must land exactly the event rows the funnels are computed from, and
 * (complementing playground-isolation.test.ts) a sandbox turn must stay silent.
 * Events asserted here: signup_completed, first_source_added, agent_published,
 * widget_installed, first_live_conversation, handoff_accepted,
 * handoff_completed, upgrade_started, upgrade_completed (handoff_requested and
 * first_grounded_answer are pinned on the engine paths in playground-isolation
 * / chat-engine suites — they need the streaming LLM stub).
 */

async function events(orgId: string, type: string) {
  return db.analyticsEvent.findMany({ where: { orgId, eventType: type } });
}

describe("PHASE 7 funnel events — each journey step writes its event", () => {
  it("signup_completed is emitted when an org is created", async () => {
    const res = await callRoute(registerPOST, buildRequest("/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
      body: JSON.stringify({ email: `${uniq("mail")}@tests.local`, password: "correct-horse-battery", name: uniq("Name"), orgName: uniq("Org") }),
    }));
    expect(res.status).toBe(200);
    const body = await jsonOf<{ user: { id: string } }>(res);
    const membership = await db.membership.findFirst({ where: { userId: body.user.id } });
    expect(membership).toBeTruthy();
    const rows = await events(membership!.orgId, "signup_completed");
    expect(rows).toHaveLength(1);
    expect(rows[0].entityRef).toBe(body.user.id);
  });

  it("first_source_added fires once (org's first source) and the second add stays silent", async () => {
    const org = await seedOrg({ plan: "BUSINESS" });
    const user = await seedUser();
    await seedMembership(user.id, org.id, "AGENT_MANAGER");
    const token = await seedSessionFor(user.id);
    await seedAgent(org.id);

    const add = () =>
      callRoute(knowledgeTextPOST, buildRequest("/api/knowledge/text", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: uniq("Src"), text: `${uniq("t")} — محتوى كافٍ للاختبار يتمدد فوق الحد الأدنى المطلوب للنص القصير` }),
      }), { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: {} });

    const first = await add();
    expect(first.status).toBe(201);
    expect(await events(org.id, "first_source_added")).toHaveLength(1);

    const second = await add();
    expect(second.status).toBe(201);
    expect(await events(org.id, "first_source_added")).toHaveLength(1); // once per org
  });

  it("agent_published fires on a version-minting publish and stays silent on the idempotent re-publish", async () => {
    const org = await seedOrg({ plan: "BUSINESS" });
    const user = await seedUser();
    await seedMembership(user.id, org.id, "ADMIN");
    const token = await seedSessionFor(user.id);
    const agent = await seedAgent(org.id, { status: "DRAFT" });

    const publish = () =>
      callRoute(publishPOST, buildRequest(`/api/agents/${agent.id}/publish`, { method: "POST" }), {
        scopeHeaders: authHeaders(token, org.id, uniqueIp()),
        params: { id: agent.id },
      });

    expect((await publish()).status).toBe(200);
    expect(await events(org.id, "agent_published")).toHaveLength(1);
    // Idempotent re-publish (unchanged config) → no second event.
    expect((await publish()).status).toBe(200);
    expect(await events(org.id, "agent_published")).toHaveLength(1);
  });

  it("widget handshake emits widget_installed + first_live_conversation once per org", async () => {
    const org = await seedOrg({ plan: "BUSINESS" });
    const agent = await seedAgent(org.id, { allowedOrigins: '["https://customer.example"]' });

    const handshake = () =>
      callRoute(sessionPOST, buildRequest(`/api/widget/${agent.publicId}/session`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://customer.example" },
        body: JSON.stringify({ visitorId: uniq("visitor") }),
      }), { params: { publicId: agent.publicId } });

    expect((await handshake()).status).toBe(200);
    expect(await events(org.id, "widget_installed")).toHaveLength(1);
    expect(await events(org.id, "first_live_conversation")).toHaveLength(1);
    // A second visitor's handshake keeps the SAME funnel state — no new rows.
    expect((await handshake()).status).toBe(200);
    expect(await events(org.id, "widget_installed")).toHaveLength(1);
    expect(await events(org.id, "first_live_conversation")).toHaveLength(1);
  });

  it("handoff_accepted on takeover; resolving a never-taken AI thread is NOT a handoff completion", async () => {
    const org = await seedOrg({ plan: "BUSINESS" });
    const user = await seedUser();
    await seedMembership(user.id, org.id, "SUPPORT_AGENT");
    const token = await seedSessionFor(user.id);
    const agent = await seedAgent(org.id);

    // Pure AI thread (never taken over): resolve is a normal AI close —
    // no handoff event.
    const aiConv = await seedConversation(org.id, agent.id, hashToken(newToken()), uniq("visitor"));
    const resolveAi = await callRoute(resolvePOST, buildRequest(`/api/conversations/${aiConv.id}/resolve`, { method: "POST" }), {
      scopeHeaders: authHeaders(token, org.id, uniqueIp()),
      params: { id: aiConv.id },
    });
    expect(resolveAi.status).toBe(200);
    expect(await events(org.id, "handoff_accepted")).toHaveLength(0);
    expect(await events(org.id, "handoff_completed")).toHaveLength(0);

    // Escalated thread (AI requested handoff): takeover → accepted; resolve →
    // completed (the thread entered the human loop).
    const escConv = await seedConversation(org.id, agent.id, hashToken(newToken()), uniq("visitor"));
    await db.conversation.update({ where: { id: escConv.id }, data: { status: "ESCALATED", escalationReason: "طلب العميل" } });
    const takeEsc = await callRoute(takeoverPOST, buildRequest(`/api/conversations/${escConv.id}/takeover`, { method: "POST" }), {
      scopeHeaders: authHeaders(token, org.id, uniqueIp()),
      params: { id: escConv.id },
    });
    expect(takeEsc.status).toBe(200);
    expect(await events(org.id, "handoff_accepted")).toHaveLength(1);
    const resolveEsc = await callRoute(resolvePOST, buildRequest(`/api/conversations/${escConv.id}/resolve`, { method: "POST" }), {
      scopeHeaders: authHeaders(token, org.id, uniqueIp()),
      params: { id: escConv.id },
    });
    expect(resolveEsc.status).toBe(200);
    expect(await events(org.id, "handoff_completed")).toHaveLength(1);
  });

  it("sandbox plan activation emits upgrade_started + upgrade_completed; TRIAL stays silent", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const user = await seedUser();
    await seedMembership(user.id, org.id, "ADMIN");
    const token = await seedSessionFor(user.id);

    const subscribe = (plan: string) =>
      callRoute(subscribePOST, buildRequest("/api/billing/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ plan }),
      }), { scopeHeaders: authHeaders(token, org.id, uniqueIp()) });

    // TRIAL: not an upgrade — no funnel rows.
    expect((await subscribe("TRIAL")).status).toBe(200);
    expect(await events(org.id, "upgrade_started")).toHaveLength(0);
    expect(await events(org.id, "upgrade_completed")).toHaveLength(0);

    // Paid plan (sandbox apply): started + completed, exactly once.
    expect((await subscribe("STARTER")).status).toBe(200);
    expect(await events(org.id, "upgrade_started")).toHaveLength(1);
    expect(await events(org.id, "upgrade_completed")).toHaveLength(1);
  });
});
