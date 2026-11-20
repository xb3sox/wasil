import { describe, expect, it } from "vitest";
import { POST as acceptPOST } from "@/app/api/team/accept/route";
import { POST as ratePOST } from "@/app/api/conversations/[id]/rate/route";
import { POST as retrainPOST } from "@/app/api/agents/[id]/retrain/route";
import { GET as contactsGET } from "@/app/api/contacts/route";
import { GET as funnelsGET } from "@/app/api/platform/funnels/route";
import { db } from "@/lib/db";
import { sha256Field } from "@/lib/server/crypto";
import { hashToken } from "@/lib/server/auth";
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
 * ISSUE-127 endpoint re-triage pins — the five routes the 2026-11-21
 * re-triage found without direct regression pins (all landed 2026-11-14…20
 * and were verified by their owning issues; this file pins their
 * security-relevant contracts so the re-triage verdicts are enforced):
 *  - POST /api/team/accept (ISSUE-107): session + invite-token email binding.
 *  - POST /api/conversations/[id]/rate: SUPPORT_AGENT, org-scoped, AI-only.
 *  - POST /api/agents/[id]/retrain: AGENT_MANAGER, org-scoped, honest
 *    no-content outcome (PENDING TEXT source without chunks → FAILED with
 *    guidance, processed: 0 — never a silent no-op).
 *  - GET /api/contacts: SUPPORT_AGENT, org-scoped list + detail.
 *  - GET /api/platform/funnels: platform-staff-only access matrix (funnel
 *    event *emission* is pinned in funnel-events.test.ts; this pins the
 *    route's guard, mirroring mission-route.test.ts for /api/mission).
 */

const userHeaders = (token: string) => ({
  cookie: `wasil_session=${token}`,
  "sec-fetch-site": "same-origin",
});

async function staff(role = "SUPPORT_AGENT") {
  const org = await seedOrg({ plan: "BUSINESS" });
  const user = await seedUser();
  await seedMembership(user.id, org.id, role);
  const token = await seedSessionFor(user.id);
  return { org, user, token };
}

async function seedInvite(orgId: string, email: string) {
  const raw = uniq("invitetoken");
  return {
    raw,
    row: await db.invite.create({
      data: {
        orgId,
        email,
        role: "SUPPORT_AGENT",
        tokenHash: sha256Field(raw),
        tokenPrefix: "tst",
        status: "PENDING",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    }),
  };
}

describe("POST /api/team/accept — session + email-bound invite token", () => {
  it("401 unauthenticated", async () => {
    const res = await callRoute(
      acceptPOST,
      buildRequest("/api/team/accept", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: "x".repeat(12) }) }),
    );
    expect(res.status).toBe(401);
  });

  it("403 signed-in as a different email — a forwarded token grants nothing", async () => {
    const owner = await staff("OWNER");
    const invitee = await seedUser();
    const inviteeToken = await seedSessionFor(invitee.id);
    const invite = await seedInvite(owner.org.id, `real-invitee-${uniq("x")}@tests.local`);
    const res = await callRoute(
      acceptPOST,
      buildRequest("/api/team/accept", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: invite.raw }) }),
      { scopeHeaders: userHeaders(inviteeToken) },
    );
    expect(res.status).toBe(403);
    const body = await jsonOf<{ code?: string }>(res);
    expect(body.code).toBe("FORBIDDEN");
  });

  it("404 garbage token (signed-in)", async () => {
    const user = await seedUser();
    const token = await seedSessionFor(user.id);
    const res = await callRoute(
      acceptPOST,
      buildRequest("/api/team/accept", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: `nope-${uniq("t")}` }) }),
      { scopeHeaders: userHeaders(token) },
    );
    expect(res.status).toBe(404);
  });

  it("200 happy path: membership minted + invite burned; replay after burn is an honest 404", async () => {
    const owner = await staff("OWNER");
    const email = `${uniq("invitee")}@tests.local`;
    const invitee = await db.user.create({
      data: { email, name: uniq("Invitee"), passwordHash: "tests:never-verified" },
    });
    const inviteeToken = await seedSessionFor(invitee.id);
    const invite = await seedInvite(owner.org.id, email);

    const res = await callRoute(
      acceptPOST,
      buildRequest("/api/team/accept", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: invite.raw }) }),
      { scopeHeaders: userHeaders(inviteeToken) },
    );
    expect(res.status).toBe(200);
    const body = await jsonOf<{ ok?: boolean; alreadyMember?: boolean; role?: string }>(res);
    expect(body.ok).toBe(true);
    expect(body.alreadyMember).toBe(false);
    expect(body.role).toBe("SUPPORT_AGENT");

    const membership = await db.membership.findUnique({
      where: { userId_orgId: { userId: invitee.id, orgId: owner.org.id } },
    });
    expect(membership?.role).toBe("SUPPORT_AGENT");
    const burned = await db.invite.findUnique({ where: { id: invite.row.id } });
    expect(burned?.status).toBe("ACCEPTED");

    const again = await callRoute(
      acceptPOST,
      buildRequest("/api/team/accept", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: invite.raw }) }),
      { scopeHeaders: userHeaders(inviteeToken) },
    );
    // The invite was burned by the first accept — a replay fail-closes with
    // 404 (never a second membership mint, never a silent no-op).
    expect(again.status).toBe(404);
  });

  it("200 alreadyMember: a member whose invite is still PENDING burns it idempotently", async () => {
    const owner = await staff("OWNER");
    const email = `${uniq("invitee")}@tests.local`;
    const invitee = await db.user.create({
      data: { email, name: uniq("Invitee"), passwordHash: "tests:never-verified" },
    });
    await seedMembership(invitee.id, owner.org.id, "SUPPORT_AGENT");
    const inviteeToken = await seedSessionFor(invitee.id);
    const invite = await seedInvite(owner.org.id, email);

    const res = await callRoute(
      acceptPOST,
      buildRequest("/api/team/accept", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: invite.raw }) }),
      { scopeHeaders: userHeaders(inviteeToken) },
    );
    expect(res.status).toBe(200);
    const body = await jsonOf<{ ok?: boolean; alreadyMember?: boolean; role?: string }>(res);
    expect(body.ok).toBe(true);
    expect(body.alreadyMember).toBe(true);
    expect(body.role).toBe("SUPPORT_AGENT");
    const burned = await db.invite.findUnique({ where: { id: invite.row.id } });
    expect(burned?.status).toBe("ACCEPTED");
  });
});

describe("POST /api/conversations/[id]/rate — staff CSAT marking", () => {
  it("401 unauthenticated", async () => {
    const res = await callRoute(
      ratePOST,
      buildRequest("/api/conversations/x/rate", { method: "POST", body: JSON.stringify({ messageId: "m", rating: "UP" }) }),
      { params: { id: "x" } },
    );
    expect(res.status).toBe(401);
  });

  it("404 cross-org conversation (tenant isolation)", async () => {
    const orgA = await staff();
    const outsider = await staff();
    const agent = await seedAgent(orgA.org.id);
    const conv = await seedConversation(orgA.org.id, agent.id, hashToken(uniq("sess")), uniq("visitor"));
    const res = await callRoute(
      ratePOST,
      buildRequest(`/api/conversations/${conv.id}/rate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messageId: "m", rating: "UP" }) }),
      { scopeHeaders: authHeaders(outsider.token, outsider.org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res.status).toBe(404);
  });

  it("400 non-AI messages cannot be rated", async () => {
    const actor = await staff();
    const agent = await seedAgent(actor.org.id);
    const conv = await seedConversation(actor.org.id, agent.id, hashToken(uniq("sess")), uniq("visitor"));
    const msg = await db.message.create({
      data: { conversationId: conv.id, orgId: actor.org.id, senderType: "VISITOR", content: "مرحبا" },
    });
    const res = await callRoute(
      ratePOST,
      buildRequest(`/api/conversations/${conv.id}/rate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messageId: msg.id, rating: "UP" }) }),
      { scopeHeaders: authHeaders(actor.token, actor.org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res.status).toBe(400);
  });

  it("200 upsert: vote flips, note kept when a re-vote omits it", async () => {
    const actor = await staff();
    const agent = await seedAgent(actor.org.id);
    const conv = await seedConversation(actor.org.id, agent.id, hashToken(uniq("sess")), uniq("visitor"));
    const msg = await db.message.create({
      data: { conversationId: conv.id, orgId: actor.org.id, senderType: "AI", content: "الجواب" },
    });
    const call = (body: unknown) =>
      callRoute(
        ratePOST,
        buildRequest(`/api/conversations/${conv.id}/rate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
        { scopeHeaders: authHeaders(actor.token, actor.org.id, uniqueIp()), params: { id: conv.id } },
      );
    expect((await call({ messageId: msg.id, rating: "UP" })).status).toBe(200);
    expect((await call({ messageId: msg.id, rating: "DOWN", note: "ضعيف" })).status).toBe(200);
    expect((await call({ messageId: msg.id, rating: "UP" })).status).toBe(200);
    const row = await db.message.findUnique({ where: { id: msg.id } });
    expect(row?.rating).toBe("UP");
    expect(row?.ratingNote).toBe("ضعيف");
  });
});

describe("POST /api/agents/[id]/retrain — manual retrain", () => {
  it("401 unauthenticated", async () => {
    const res = await callRoute(retrainPOST, buildRequest("/api/agents/x/retrain", { method: "POST" }), { params: { id: "x" } });
    expect(res.status).toBe(401);
  });

  it("403 SUPPORT_AGENT — retraining is AGENT_MANAGER+", async () => {
    const actor = await staff("SUPPORT_AGENT");
    const agent = await seedAgent(actor.org.id);
    const res = await callRoute(retrainPOST, buildRequest(`/api/agents/${agent.id}/retrain`, { method: "POST" }), {
      scopeHeaders: authHeaders(actor.token, actor.org.id, uniqueIp()),
      params: { id: agent.id },
    });
    expect(res.status).toBe(403);
  });

  it("404 cross-org agent (tenant isolation)", async () => {
    const orgA = await staff("AGENT_MANAGER");
    const outsider = await staff("AGENT_MANAGER");
    const agent = await seedAgent(orgA.org.id);
    const res = await callRoute(retrainPOST, buildRequest(`/api/agents/${agent.id}/retrain`, { method: "POST" }), {
      scopeHeaders: authHeaders(outsider.token, outsider.org.id, uniqueIp()),
      params: { id: agent.id },
    });
    expect(res.status).toBe(404);
  });

  it("200 honest no-content outcome: chunkless PENDING TEXT source → FAILED with guidance, processed 0", async () => {
    const actor = await staff("AGENT_MANAGER");
    const agent = await seedAgent(actor.org.id);
    const source = await db.knowledgeSource.create({
      data: { orgId: actor.org.id, agentId: agent.id, type: "TEXT", title: uniq("src"), status: "PENDING" },
    });
    const res = await callRoute(retrainPOST, buildRequest(`/api/agents/${agent.id}/retrain`, { method: "POST" }), {
      scopeHeaders: authHeaders(actor.token, actor.org.id, uniqueIp()),
      params: { id: agent.id },
    });
    expect(res.status).toBe(200);
    const body = await jsonOf<{ ok?: boolean; processed?: number }>(res);
    expect(body.ok).toBe(true);
    expect(body.processed).toBe(0);
    const row = await db.knowledgeSource.findUnique({ where: { id: source.id } });
    expect(row?.status).toBe("FAILED");
    expect(row?.error).toContain("لا يوجد محتوى");
  });
});

describe("GET /api/contacts — customer directory", () => {
  it("401 unauthenticated", async () => {
    const res = await callRoute(contactsGET, buildRequest("/api/contacts"));
    expect(res.status).toBe(401);
  });

  it("org-scoped: list shows only this org; cross-org detail is null, not a leak", async () => {
    const actor = await staff();
    const other = await staff();
    const mine = await db.contact.create({
      data: { orgId: actor.org.id, name: uniq("contact"), channel: "WIDGET" },
    });
    await db.contact.create({ data: { orgId: other.org.id, name: uniq("contact"), channel: "WIDGET" } });

    const list = await callRoute(contactsGET, buildRequest("/api/contacts"), {
      scopeHeaders: authHeaders(actor.token, actor.org.id, uniqueIp()),
    });
    expect(list.status).toBe(200);
    const listBody = await jsonOf<{ contacts: { id: string; orgId: string }[] }>(list);
    expect(listBody.contacts.some((c) => c.id === mine.id)).toBe(true);
    expect(listBody.contacts.every((c) => c.orgId === actor.org.id)).toBe(true);

    const foreign = await db.contact.findFirst({ where: { orgId: other.org.id } });
    const detail = await callRoute(contactsGET, buildRequest(`/api/contacts?id=${foreign?.id}`), {
      scopeHeaders: authHeaders(actor.token, actor.org.id, uniqueIp()),
    });
    expect(detail.status).toBe(200);
    const detailBody = await jsonOf<{ contact: unknown }>(detail);
    expect(detailBody.contact).toBeNull();
  });
});

describe("GET /api/platform/funnels — staff growth funnels access matrix", () => {
  it("401 unauthenticated", async () => {
    const res = await callRoute(funnelsGET, buildRequest("/api/platform/funnels"));
    expect(res.status).toBe(401);
  });

  it("403 workspace user — platform staff only", async () => {
    const actor = await staff();
    const res = await callRoute(funnelsGET, buildRequest("/api/platform/funnels"), {
      scopeHeaders: authHeaders(actor.token, actor.org.id, uniqueIp()),
    });
    expect(res.status).toBe(403);
  });

  it("200 platform admin: five step-count funnels + honest visit_to_signup gap", async () => {
    const admin = await seedUser({ isPlatformAdmin: true });
    const token = await seedSessionFor(admin.id);
    const res = await callRoute(funnelsGET, buildRequest("/api/platform/funnels"), {
      scopeHeaders: userHeaders(token),
    });
    expect(res.status).toBe(200);
    const body = await jsonOf<{ funnels: { id: string; steps: unknown[] }[]; unavailable: { id: string; reason: string }[] }>(res);
    expect(body.funnels.map((f) => f.id)).toEqual([
      "signup_to_grounded_answer",
      "grounded_answer_to_publish",
      "publish_to_first_conversation",
      "handoff_response",
      "trial_to_paid",
    ]);
    for (const f of body.funnels) expect(f.steps.length).toBeGreaterThan(0);
    expect(body.unavailable[0]?.id).toBe("visit_to_signup");
    expect(body.unavailable[0]?.reason).toBe("NO_VISIT_INSTRUMENTATION");
  });
});
