import { describe, expect, it } from "vitest";
import { POST as invitePOST } from "@/app/api/team/invite/route";
import { POST as revokePOST } from "@/app/api/team/revoke/route";
import { POST as transferPOST } from "@/app/api/team/transfer-ownership/route";
import { DELETE as teamDELETE } from "@/app/api/team/[id]/route";
import { POST as registerPOST } from "@/app/api/auth/register/route";
import { db } from "@/lib/db";
import {
  authHeaders,
  buildRequest,
  callRoute,
  jsonOf,
  seedMembership,
  seedOrg,
  seedSessionFor,
  seedUser,
  uniq,
  uniqueIp,
} from "./helpers";

/**
 * Audit r2 (R2-E work order, P0): the privilege-escalation surface around
 * team management was verified manually in 062 but never regression-pinned.
 * Pins the authorization matrix (invite = ADMIN+, transfer = OWNER only),
 * the re-invite refresh contract, revoke, and invite acceptance through the
 * register route. Route bodies: invite {email, role}, revoke {inviteId},
 * transfer {membershipId}; the raw invite token is returned exactly once in
 * the invite response (`invite.token`). Orgs seed on BUSINESS so the TRIAL
 * member cap (2) never masks the gates under test.
 */

async function actor(role: string) {
  const org = await seedOrg({ plan: "BUSINESS" });
  const user = await seedUser();
  await seedMembership(user.id, org.id, role);
  const token = await seedSessionFor(user.id);
  return { org, user, token };
}

describe("POST /api/team/invite — authorization + refresh", () => {
  it("403s AGENT_MANAGER (below the ADMIN gate)", async () => {
    const { org, token } = await actor("AGENT_MANAGER");
    const req = buildRequest("/api/team/invite", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${uniq("i")}@tests.local`, role: "SUPPORT_AGENT" }),
    });
    const res = await callRoute(invitePOST, req, { scopeHeaders: authHeaders(token, org.id, uniqueIp()) });
    expect(res.status).toBe(403);
  });

  it("ADMIN invite succeeds exactly once; re-invite refreshes the same row (never stacks)", async () => {
    const { org, token } = await actor("ADMIN");
    const email = `${uniq("invitee")}@tests.local`;
    const inviteOnce = async (role: string) => {
      const req = buildRequest("/api/team/invite", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, role }),
      });
      return callRoute(invitePOST, req, { scopeHeaders: authHeaders(token, org.id, uniqueIp()) });
    };
    const first = await inviteOnce("SUPPORT_AGENT");
    expect(first.status).toBe(200); // jsonOk default (201 would over-constrain the contract)
    const firstBody = await jsonOf<{ invite: { token: string; role: string } }>(first);
    expect(firstBody.invite.token).toMatch(/.+/);

    const second = await inviteOnce("AGENT_MANAGER");
    expect(second.status).toBe(200); // refresh path returns 200 (jsonOk default)
    const secondBody = await jsonOf<{ invite: { token: string; role: string } }>(second);
    expect(secondBody.invite.role).toBe("AGENT_MANAGER");

    const invites = await db.invite.findMany({ where: { orgId: org.id, email } });
    expect(invites).toHaveLength(1); // refreshed, not duplicated
    expect(invites[0].role).toBe("AGENT_MANAGER");
  });

  it("revoke kills a pending invite so the seat frees up", async () => {
    const { org, token } = await actor("ADMIN");
    const email = `${uniq("revoked")}@tests.local`;
    const req1 = buildRequest("/api/team/invite", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, role: "VIEWER" }),
    });
    const created = await callRoute(invitePOST, req1, { scopeHeaders: authHeaders(token, org.id, uniqueIp()) });
    const { invite } = await jsonOf<{ invite: { id: string } }>(created);

    const req2 = buildRequest("/api/team/revoke", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ inviteId: invite.id }),
    });
    expect((await callRoute(revokePOST, req2, { scopeHeaders: authHeaders(token, org.id, uniqueIp()) })).status).toBe(200);
    expect((await db.invite.findUnique({ where: { id: invite.id } }))?.status).toBe("REVOKED");
  });
});

describe("POST /api/team/transfer-ownership — OWNER-only atomic swap", () => {
  it("403s an ADMIN (must be the current OWNER)", async () => {
    const { org, token } = await actor("ADMIN");
    const target = await seedUser();
    const targetMembership = await seedMembership(target.id, org.id, "ADMIN");
    const req = buildRequest("/api/team/transfer-ownership", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ membershipId: targetMembership.id }),
    });
    const res = await callRoute(transferPOST, req, { scopeHeaders: authHeaders(token, org.id, uniqueIp()) });
    expect(res.status).toBe(403);
  });

  it("OWNER transfers: target becomes OWNER, previous owner demoted to ADMIN", async () => {
    const { org, user: owner, token } = await actor("OWNER");
    const target = await seedUser();
    const targetMembership = await seedMembership(target.id, org.id, "ADMIN");
    const req = buildRequest("/api/team/transfer-ownership", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ membershipId: targetMembership.id }),
    });
    const res = await callRoute(transferPOST, req, { scopeHeaders: authHeaders(token, org.id, uniqueIp()) });
    expect(res.status).toBe(200);
    const ownerRow = await db.membership.findUnique({ where: { userId_orgId: { userId: owner.id, orgId: org.id } } });
    const targetRow = await db.membership.findUnique({ where: { userId_orgId: { userId: target.id, orgId: org.id } } });
    expect(ownerRow?.role).toBe("ADMIN");
    expect(targetRow?.role).toBe("OWNER");
  });
});

describe("invite acceptance through /api/auth/register", () => {
  it("registering with a valid invite token grants membership with the invited role", async () => {
    const { org, token } = await actor("ADMIN");
    const email = `${uniq("accept")}@tests.local`;
    const req1 = buildRequest("/api/team/invite", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, role: "AGENT_MANAGER" }),
    });
    const created = await callRoute(invitePOST, req1, { scopeHeaders: authHeaders(token, org.id, uniqueIp()) });
    const { invite } = await jsonOf<{ invite: { token: string } }>(created);

    const req2 = buildRequest("/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
      body: JSON.stringify({ email, password: "accept-pass-1", name: uniq("Acceptor"), inviteToken: invite.token }),
    });
    const res = await callRoute(registerPOST, req2);
    expect(res.status).toBe(200);

    // The invited user joined THIS org with the invited role.
    const user = await db.user.findUnique({ where: { email } });
    const row = await db.membership.findUnique({ where: { userId_orgId: { userId: user!.id, orgId: org.id } } });
    expect(row?.role).toBe("AGENT_MANAGER");
    // The invite is consumed.
    const inviteRow = await db.invite.findFirst({ where: { orgId: org.id, email } });
    expect(inviteRow?.status).toBe("ACCEPTED");
  });
});

// Audit r5 (R5A-1): F-17 peer-admin protection now covers EVERY mutation path.
// The role route already refuses demoting a fellow admin ("one admin cannot
// erase another's oversight"); membership DELETE is the strictly stronger
// touch and was reachable by a plain ADMIN.
describe("DELETE /api/team/[id] — F-17 peer-admin protection (audit r5)", () => {
  it("403s an ADMIN deleting a fellow ADMIN's membership (parity with the role route)", async () => {
    const { org, token } = await actor("ADMIN");
    const adminB = await seedUser();
    const adminBMembership = await seedMembership(adminB.id, org.id, "ADMIN");
    const req = buildRequest(`/api/team/${adminBMembership.id}`, { method: "DELETE" });
    const res = await callRoute(teamDELETE, req, {
      scopeHeaders: authHeaders(token, org.id, uniqueIp()),
      params: { id: adminBMembership.id },
    });
    expect(res.status).toBe(403);
    // The row survives — no partial destructive effect.
    expect(await db.membership.findUnique({ where: { id: adminBMembership.id } })).not.toBeNull();
  });

  it("OWNER still removes an ADMIN (the documented OWNER-only action)", async () => {
    const { org, token } = await actor("OWNER");
    const adminB = await seedUser();
    const adminBMembership = await seedMembership(adminB.id, org.id, "ADMIN");
    const req = buildRequest(`/api/team/${adminBMembership.id}`, { method: "DELETE" });
    const res = await callRoute(teamDELETE, req, {
      scopeHeaders: authHeaders(token, org.id, uniqueIp()),
      params: { id: adminBMembership.id },
    });
    expect(res.status).toBe(200);
    expect(await db.membership.findUnique({ where: { id: adminBMembership.id } })).toBeNull();
  });
});
