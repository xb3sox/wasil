import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { GET as agentGET } from "@/app/api/agents/[id]/route";
import { PATCH as teamRolePATCH } from "@/app/api/team/role/route";
import { GET as knowledgeGET } from "@/app/api/knowledge/[id]/route";
import { PATCH as leadPATCH } from "@/app/api/leads/[id]/route";
import { GET as conversationGET } from "@/app/api/conversations/[id]/route";
import { DELETE as apiKeyDELETE } from "@/app/api/api-keys/[id]/route";
import { PATCH as webhookPATCH } from "@/app/api/webhooks/[id]/route";
import { POST as widgetSessionPOST } from "@/app/api/widget/[publicId]/session/route";
import { db } from "@/lib/db";
import { AUDIT_ACTIONS } from "@/lib/server/audit";
import { hashToken, newToken } from "@/lib/server/auth";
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
 * ISSUE-031 integration suite — tenant isolation.
 * Pins:
 *  - agent-utils.ts:111-115 (getOrgAgent): resolution is server-side only —
 *    a member of org A can never read org B's agent (404, not 403 — no
 *    existence leak) — guard.ts:56-60 contract.
 *  - guard.ts:77-79: role matrix (VIEWER < AGENT_MANAGER for agent reads).
 *  - team/role/route.ts:35-43: OWNER rows immutable (F-17) + self-lockout.
 *  - widget session route:85-124: capability echo-verify — a wrong token can
 *    never resume an existing thread; a fresh thread is issued instead and
 *    only the SHA-256 of the capability is stored (auth.ts:87).
 */

describe("org scoping — server-side resolution only (agent-utils.ts:111)", () => {
  it("GET another org's agent → 404 NOT_FOUND (no existence leak)", async () => {
    const orgA = await seedOrg();
    const userA = await seedUser();
    await seedMembership(userA.id, orgA.id, "AGENT_MANAGER");
    const token = await seedSessionFor(userA.id);

    const orgB = await seedOrg();
    const agentB = await seedAgent(orgB.id);

    const res = await callRoute(
      agentGET,
      buildRequest(`/api/agents/${agentB.id}`),
      { scopeHeaders: authHeaders(token, orgA.id, uniqueIp()), params: { id: agentB.id } },
    );
    expect(res.status).toBe(404);
    const body = await jsonOf(res);
    expect(body.code).toBe("NOT_FOUND");
  });

  it("GET own org's agent → 200 with the DTO", async () => {
    const org = await seedOrg();
    const user = await seedUser();
    await seedMembership(user.id, org.id, "AGENT_MANAGER");
    const token = await seedSessionFor(user.id);
    const agent = await seedAgent(org.id);

    const res = await callRoute(
      agentGET,
      buildRequest(`/api/agents/${agent.id}`),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: agent.id } },
    );
    expect(res.status).toBe(200);
    const body = await jsonOf<{ id: string; publicId: string; orgId: string }>(res);
    expect(body.id).toBe(agent.id);
    expect(body.publicId).toBe(agent.publicId);
    expect(body.orgId).toBe(org.id);
  });

  it("unauthenticated request → 401", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id);
    const res = await callRoute(
      agentGET,
      buildRequest(`/api/agents/${agent.id}`),
      { scopeHeaders: { "sec-fetch-site": "same-origin" }, params: { id: agent.id } },
    );
    expect(res.status).toBe(401);
    expect((await jsonOf(res)).code).toBe("UNAUTHORIZED");
  });

  it("VIEWER role below the AGENT_MANAGER gate → 403 (guard.ts:77)", async () => {
    const org = await seedOrg();
    const user = await seedUser();
    await seedMembership(user.id, org.id, "VIEWER");
    const token = await seedSessionFor(user.id);
    const agent = await seedAgent(org.id);

    const res = await callRoute(
      agentGET,
      buildRequest(`/api/agents/${agent.id}`),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: agent.id } },
    );
    expect(res.status).toBe(403);
    expect((await jsonOf(res)).code).toBe("FORBIDDEN");
  });
});

describe("role-change guards (team/role/route.ts:35-49)", () => {
  it("an ADMIN cannot change their OWN role (self-lockout, line 41)", async () => {
    const org = await seedOrg();
    const admin = await seedUser();
    const own = await seedMembership(admin.id, org.id, "ADMIN");
    const token = await seedSessionFor(admin.id);

    const res = await callRoute(
      teamRolePATCH,
      buildRequest("/api/team/role", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ membershipId: own.id, role: "VIEWER" }),
      }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()) },
    );
    expect(res.status).toBe(403);
    expect((await jsonOf(res)).code).toBe("FORBIDDEN");
    // Guard must have fired before any DB write.
    const after = await (await import("@/lib/db")).db.membership.findUnique({ where: { id: own.id } });
    expect(after?.role).toBe("ADMIN");
  });

  it("ADMIN rows are OWNER-managed — an ADMIN cannot modify a fellow admin (F-17, line 47)", async () => {
    const org = await seedOrg();
    const admin1 = await seedUser();
    const admin2 = await seedUser();
    await seedMembership(admin1.id, org.id, "ADMIN");
    const target = await seedMembership(admin2.id, org.id, "ADMIN");
    const token = await seedSessionFor(admin1.id);

    const res = await callRoute(
      teamRolePATCH,
      buildRequest("/api/team/role", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ membershipId: target.id, role: "VIEWER" }),
      }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()) },
    );
    expect(res.status).toBe(403);
    expect((await jsonOf(res)).code).toBe("FORBIDDEN");
  });

  it("OWNER rows are immutable for everyone (line 35)", async () => {
    const org = await seedOrg();
    const admin = await seedUser();
    await seedMembership(admin.id, org.id, "ADMIN");
    const ownerUser = await seedUser();
    const ownerRow = await seedMembership(ownerUser.id, org.id, "OWNER");
    const token = await seedSessionFor(admin.id);

    const res = await callRoute(
      teamRolePATCH,
      buildRequest("/api/team/role", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ membershipId: ownerRow.id, role: "SUPPORT_AGENT" }),
      }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()) },
    );
    expect(res.status).toBe(403);
    expect((await jsonOf(res)).code).toBe("FORBIDDEN");
  });

  it("positive path: an ADMIN may change a lower-role member — 200, row updated, audited (route.ts:50-51)", async () => {
    const org = await seedOrg();
    const admin = await seedUser();
    await seedMembership(admin.id, org.id, "ADMIN");
    const member = await seedUser();
    const target = await seedMembership(member.id, org.id, "SUPPORT_AGENT");
    const token = await seedSessionFor(admin.id);

    const res = await callRoute(
      teamRolePATCH,
      buildRequest("/api/team/role", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ membershipId: target.id, role: "VIEWER" }),
      }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()) },
    );
    expect(res.status).toBe(200);
    expect(await jsonOf(res)).toEqual({ ok: true });
    const after = await db.membership.findUnique({ where: { id: target.id } });
    expect(after?.role).toBe("VIEWER");
    const entry = await db.auditEvent.findFirst({
      where: { orgId: org.id, action: AUDIT_ACTIONS.TEAM_ROLE_CHANGE, resourceRef: target.id },
    });
    expect(entry).not.toBeNull();
  });

  it("cross-org membership targeting → 404 — never a cross-tenant write (route.ts:32-33)", async () => {
    const orgA = await seedOrg();
    const admin = await seedUser();
    await seedMembership(admin.id, orgA.id, "ADMIN");
    const token = await seedSessionFor(admin.id);
    const orgB = await seedOrg();
    const memberB = await seedUser();
    const targetB = await seedMembership(memberB.id, orgB.id, "SUPPORT_AGENT");

    const res = await callRoute(
      teamRolePATCH,
      buildRequest("/api/team/role", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ membershipId: targetB.id, role: "VIEWER" }),
      }),
      { scopeHeaders: authHeaders(token, orgA.id, uniqueIp()) },
    );
    expect(res.status).toBe(404);
    expect((await jsonOf(res)).code).toBe("NOT_FOUND");
    const after = await db.membership.findUnique({ where: { id: targetB.id } });
    expect(after?.role).toBe("SUPPORT_AGENT");
  });

  it("even the OWNER cannot change their OWN row — ownership moves via transfer only (route.ts:35-43)", async () => {
    const org = await seedOrg();
    const owner = await seedUser();
    const own = await seedMembership(owner.id, org.id, "OWNER");
    const token = await seedSessionFor(owner.id);

    const res = await callRoute(
      teamRolePATCH,
      buildRequest("/api/team/role", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ membershipId: own.id, role: "ADMIN" }),
      }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()) },
    );
    expect(res.status).toBe(403);
    expect((await jsonOf(res)).code).toBe("FORBIDDEN");
    const after = await db.membership.findUnique({ where: { id: own.id } });
    expect(after?.role).toBe("OWNER");
  });
});

describe("widget session capability — hash-at-rest + echo-verify (widget session route:85-124)", () => {
  it("issues a fresh thread and stores ONLY the SHA-256 of the capability", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id, { status: "ACTIVE" });

    const res = await callRoute(
      widgetSessionPOST,
      buildRequest(`/api/widget/${agent.publicId}/session`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
        body: JSON.stringify({ visitorId: uniq("visitor") }),
      }),
      { params: { publicId: agent.publicId } },
    );
    expect(res.status).toBe(200);
    const body = await jsonOf<{ conversationId: string; sessionToken: string }>(res);

    const row = await (await import("@/lib/db")).db.conversation.findUnique({ where: { id: body.conversationId } });
    expect(row).not.toBeNull();
    expect(row?.sessionTokenHash).toBe(hashToken(body.sessionToken)); // hash-at-rest
    expect(row?.sessionTokenHash).not.toBe(body.sessionToken); // raw token NEVER stored
    expect(row?.sessionTokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("a VALID capability pair resumes the SAME thread (idempotent handshake)", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id, { status: "ACTIVE" });
    const visitorId = uniq("visitor");
    const token = newToken();
    const conv = await seedConversation(org.id, agent.id, hashToken(token), visitorId);

    const res = await callRoute(
      widgetSessionPOST,
      buildRequest(`/api/widget/${agent.publicId}/session`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
        body: JSON.stringify({ visitorId, conversationId: conv.id, sessionToken: token }),
      }),
      { params: { publicId: agent.publicId } },
    );
    expect(res.status).toBe(200);
    const body = await jsonOf<{ conversationId: string; sessionToken: string }>(res);
    expect(body.conversationId).toBe(conv.id);
    expect(body.sessionToken).toBe(token); // same capability echoed — never re-issued for others
  });

  it("a WRONG token gets a FRESH thread — an existing thread's capability is never re-issued", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id, { status: "ACTIVE" });
    const visitorId = uniq("visitor");
    const realToken = newToken();
    const conv = await seedConversation(org.id, agent.id, hashToken(realToken), visitorId);

    const forged = createHash("sha256").update("forged").digest("hex"); // valid length (64), wrong value
    const res = await callRoute(
      widgetSessionPOST,
      buildRequest(`/api/widget/${agent.publicId}/session`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
        body: JSON.stringify({ visitorId, conversationId: conv.id, sessionToken: forged }),
      }),
      { params: { publicId: agent.publicId } },
    );
    expect(res.status).toBe(200); // graceful: fresh thread, not an error
    const body = await jsonOf<{ conversationId: string; sessionToken: string }>(res);
    expect(body.conversationId).not.toBe(conv.id); // fresh thread
    expect(body.sessionToken).not.toBe(forged);
    // The forged token must not have been bound to the original conversation.
    const original = await (await import("@/lib/db")).db.conversation.findUnique({ where: { id: conv.id } });
    expect(original?.sessionTokenHash).toBe(hashToken(realToken));
  });
});

describe("x-active-org spoof — the tenant-resolution boundary (auth.ts:255-260)", () => {
  it("a forged x-active-org header NEVER switches context to a non-member org", async () => {
    const orgA = await seedOrg();
    const userA = await seedUser();
    await seedMembership(userA.id, orgA.id, "AGENT_MANAGER");
    const token = await seedSessionFor(userA.id);

    const orgB = await seedOrg();
    const agentB = await seedAgent(orgB.id);

    // userA has NO membership in orgB — the header is honored only after the
    // userId_orgId lookup (auth.ts:256-259). If that membership gate is
    // deleted, this request resolves orgB and leaks agentB with a 200.
    const res = await callRoute(
      agentGET,
      buildRequest(`/api/agents/${agentB.id}`),
      { scopeHeaders: authHeaders(token, orgB.id, uniqueIp()), params: { id: agentB.id } },
    );
    expect(res.status).toBe(404);
    expect((await jsonOf(res)).code).toBe("NOT_FOUND");
  });

  it("the forged header also cannot deny the session's real org (membership fallback, auth.ts:273-275)", async () => {
    const orgA = await seedOrg();
    const userA = await seedUser();
    await seedMembership(userA.id, orgA.id, "AGENT_MANAGER");
    const token = await seedSessionFor(userA.id);
    const agentA = await seedAgent(orgA.id);

    const orgB = await seedOrg();

    // With the gate intact the header is rejected and resolution falls back
    // to the session's first membership (orgA) → 200. If the gate is deleted
    // the spoofed orgB wins → getOrgAgent(orgB, …) → 404 denial of service.
    const res = await callRoute(
      agentGET,
      buildRequest(`/api/agents/${agentA.id}`),
      { scopeHeaders: authHeaders(token, orgB.id, uniqueIp()), params: { id: agentA.id } },
    );
    expect(res.status).toBe(200);
    const body = await jsonOf<{ orgId: string }>(res);
    expect(body.orgId).toBe(orgA.id);
  });
});

describe("cross-org 404 matrix — every [id] route family re-checks scope server-side", () => {
  it("knowledge/[id] GET → 404 on another org's source (knowledge/[id]/route.ts:17)", async () => {
    const orgA = await seedOrg();
    const userA = await seedUser();
    await seedMembership(userA.id, orgA.id, "AGENT_MANAGER");
    const token = await seedSessionFor(userA.id);
    const orgB = await seedOrg();
    const sourceB = await db.knowledgeSource.create({ data: { orgId: orgB.id, type: "TXT", title: uniq("Doc") } });

    const res = await callRoute(
      knowledgeGET,
      buildRequest(`/api/knowledge/${sourceB.id}`),
      { scopeHeaders: authHeaders(token, orgA.id, uniqueIp()), params: { id: sourceB.id } },
    );
    expect(res.status).toBe(404);
    expect((await jsonOf(res)).code).toBe("NOT_FOUND");
  });

  it("leads/[id] PATCH → 404, no cross-tenant write (leads/[id]/route.ts:27)", async () => {
    const orgA = await seedOrg();
    const userA = await seedUser();
    await seedMembership(userA.id, orgA.id, "SUPPORT_AGENT");
    const token = await seedSessionFor(userA.id);
    const orgB = await seedOrg();
    const leadB = await db.lead.create({ data: { orgId: orgB.id, name: uniq("Lead") } });

    const res = await callRoute(
      leadPATCH,
      buildRequest(`/api/leads/${leadB.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "QUALIFIED" }),
      }),
      { scopeHeaders: authHeaders(token, orgA.id, uniqueIp()), params: { id: leadB.id } },
    );
    expect(res.status).toBe(404);
    expect((await jsonOf(res)).code).toBe("NOT_FOUND");
    const after = await db.lead.findUnique({ where: { id: leadB.id } });
    expect(after?.status).toBe("NEW"); // guard fired before any write
  });

  it("conversations/[id] GET → 404 on another org's thread (conversations/[id]/route.ts:21)", async () => {
    const orgA = await seedOrg();
    const userA = await seedUser();
    await seedMembership(userA.id, orgA.id, "SUPPORT_AGENT");
    const token = await seedSessionFor(userA.id);
    const orgB = await seedOrg();
    const agentB = await seedAgent(orgB.id);
    const convB = await seedConversation(orgB.id, agentB.id, hashToken(newToken()), uniq("visitor"));

    const res = await callRoute(
      conversationGET,
      buildRequest(`/api/conversations/${convB.id}`),
      { scopeHeaders: authHeaders(token, orgA.id, uniqueIp()), params: { id: convB.id } },
    );
    expect(res.status).toBe(404);
    expect((await jsonOf(res)).code).toBe("NOT_FOUND");
  });

  it("api-keys/[id] DELETE → 404, never revokes another org's key (api-keys/[id]/route.ts:16-17)", async () => {
    const orgA = await seedOrg();
    const userA = await seedUser();
    await seedMembership(userA.id, orgA.id, "ADMIN");
    const token = await seedSessionFor(userA.id);
    const orgB = await seedOrg();
    const keyB = await db.apiKey.create({
      data: { orgId: orgB.id, name: uniq("Key"), keyHash: uniq("keyhash"), prefix: "wasil_te" },
    });

    const res = await callRoute(
      apiKeyDELETE,
      buildRequest(`/api/api-keys/${keyB.id}`, { method: "DELETE" }),
      { scopeHeaders: authHeaders(token, orgA.id, uniqueIp()), params: { id: keyB.id } },
    );
    expect(res.status).toBe(404);
    expect((await jsonOf(res)).code).toBe("NOT_FOUND");
    const after = await db.apiKey.findUnique({ where: { id: keyB.id } });
    expect(after?.revokedAt).toBeNull();
  });

  it("webhooks/[id] PATCH → 404, no cross-tenant reconfig (webhooks/[id]/route.ts:30-31)", async () => {
    const orgA = await seedOrg();
    const userA = await seedUser();
    await seedMembership(userA.id, orgA.id, "ADMIN");
    const token = await seedSessionFor(userA.id);
    const orgB = await seedOrg();
    const hookB = await db.webhookEndpoint.create({
      data: { orgId: orgB.id, url: "https://hooks.example.test/inbox", secret: `wasil_${uniq("sec")}` },
    });

    const res = await callRoute(
      webhookPATCH,
      buildRequest(`/api/webhooks/${hookB.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ active: false }),
      }),
      { scopeHeaders: authHeaders(token, orgA.id, uniqueIp()), params: { id: hookB.id } },
    );
    expect(res.status).toBe(404);
    expect((await jsonOf(res)).code).toBe("NOT_FOUND");
    const after = await db.webhookEndpoint.findUnique({ where: { id: hookB.id } });
    expect(after?.active).toBe(true);
  });
});
