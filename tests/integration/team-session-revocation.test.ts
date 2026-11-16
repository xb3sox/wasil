import { describe, expect, it } from "vitest";
import { PATCH as rolePATCH } from "@/app/api/team/role/route";
import { POST as transferPOST } from "@/app/api/team/transfer-ownership/route";
import { GET as sessionsGET } from "@/app/api/auth/sessions/route";
import { db } from "@/lib/db";
import { hashToken, newToken } from "@/lib/server/auth";
import { AUDIT_ACTIONS } from "@/lib/server/audit";
import {
  authHeaders,
  buildRequest,
  callRoute,
  jsonOf,
  seedMembership,
  seedOrg,
  seedSessionFor,
  seedUser,
  uniqueIp,
} from "./helpers";

/**
 * ISSUE-013 (GAP 2) — role-change session revocation:
 *  - PATCH /api/team/role: a DEMOTION (new rank < current rank, canonical
 *    ROLE_LEVEL order in guard.ts) revokes EVERY session of the affected
 *    user — they re-login and the fresh session resolves the new role. The
 *    acting admin/owner's own session is untouched (self-change is blocked).
 *    Lateral or promotion changes revoke nothing.
 *  - POST /api/team/transfer-ownership: ownership moving AWAY from the
 *    former owner revokes their OTHER sessions; the acting session survives
 *    (recorded rationale in the route + threat model: the OWNER→ADMIN
 *    downgrade is re-resolved live from the membership row on every guarded
 *    request, so killing the actor's own browser mid-confirmation adds no
 *    security). The new owner's sessions are untouched.
 * Both events carry `sessionsRevoked` in the audit metadata.
 *
 * "Revoked" is asserted two ways: the DB session row (the auth store — a
 * lookup by token hash is the whole authentication decision) and, for the
 * demotion case, the old token cookie no longer authenticates a guarded
 * route end-to-end.
 */

async function ownerActor() {
  const org = await seedOrg({ plan: "BUSINESS" });
  const user = await seedUser();
  await seedMembership(user.id, org.id, "OWNER");
  const token = await seedSessionFor(user.id);
  return { org, user, token };
}

/** Extra session for a user (a "second device") — raw token returned. */
async function extraSession(userId: string): Promise<string> {
  const token = newToken();
  await db.session.create({
    data: { tokenHash: hashToken(token), userId, expiresAt: new Date(Date.now() + 3_600_000) },
  });
  return token;
}

function roleReq(membershipId: string, role: string) {
  return buildRequest("/api/team/role", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ membershipId, role }),
  });
}

describe("PATCH /api/team/role — demotion revokes the target's sessions", () => {
  it("AGENT_MANAGER → VIEWER: both target sessions die (old cookie no longer authenticates); actor unaffected", async () => {
    const { org, token: ownerToken } = await ownerActor();
    const target = await seedUser();
    const targetMembership = await seedMembership(target.id, org.id, "AGENT_MANAGER");
    const targetToken1 = await seedSessionFor(target.id);
    const targetToken2 = await extraSession(target.id);

    const res = await callRoute(
      rolePATCH,
      roleReq(targetMembership.id, "VIEWER"),
      { scopeHeaders: authHeaders(ownerToken, org.id, uniqueIp()) },
    );
    expect(res.status).toBe(200);
    expect(await jsonOf(res)).toEqual({ ok: true });

    // Role actually changed.
    const row = await db.membership.findUnique({ where: { id: targetMembership.id } });
    expect(row?.role).toBe("VIEWER");

    // The auth store no longer holds either target session — the old token
    // hashes authenticate nothing.
    expect(await db.session.findUnique({ where: { tokenHash: hashToken(targetToken1) } })).toBeNull();
    expect(await db.session.findUnique({ where: { tokenHash: hashToken(targetToken2) } })).toBeNull();

    // End-to-end: the target's old session cookie no longer authenticates.
    const stale = await callRoute(
      sessionsGET,
      buildRequest("/api/auth/sessions"),
      { scopeHeaders: { cookie: `wasil_session=${targetToken1}`, "sec-fetch-site": "same-origin" } },
    );
    expect(stale.status).toBe(401);

    // The acting owner's session is untouched.
    expect(await db.session.findUnique({ where: { tokenHash: hashToken(ownerToken) } })).not.toBeNull();

    // Audited with the revocation outcome (metadata is a JSON string).
    const entry = await db.auditEvent.findFirst({
      where: { action: AUDIT_ACTIONS.TEAM_ROLE_CHANGE, resourceRef: targetMembership.id },
    });
    expect(entry).not.toBeNull();
    const meta = JSON.parse(entry!.metadata ?? "{}") as { previousRole: string; role: string; demotion: boolean; sessionsRevoked: number };
    expect(meta).toMatchObject({ previousRole: "AGENT_MANAGER", role: "VIEWER", demotion: true, sessionsRevoked: 2 });
  });

  it("promotion (VIEWER → AGENT_MANAGER) revokes NOTHING", async () => {
    const { org, token: ownerToken } = await ownerActor();
    const target = await seedUser();
    const targetMembership = await seedMembership(target.id, org.id, "VIEWER");
    const targetToken = await seedSessionFor(target.id);

    const res = await callRoute(
      rolePATCH,
      roleReq(targetMembership.id, "AGENT_MANAGER"),
      { scopeHeaders: authHeaders(ownerToken, org.id, uniqueIp()) },
    );
    expect(res.status).toBe(200);
    expect(await db.session.findUnique({ where: { tokenHash: hashToken(targetToken) } })).not.toBeNull();
    const meta = JSON.parse(
      (await db.auditEvent.findFirst({ where: { action: AUDIT_ACTIONS.TEAM_ROLE_CHANGE, resourceRef: targetMembership.id } }))!
        .metadata ?? "{}",
    ) as { demotion: boolean; sessionsRevoked: number };
    expect(meta).toMatchObject({ demotion: false, sessionsRevoked: 0 });
  });
});

describe("POST /api/team/transfer-ownership — former owner's other sessions revoked", () => {
  it("revokes the outgoing owner's OTHER sessions, keeps the acting session, leaves the new owner's sessions alone", async () => {
    const { org, user: owner, token: ownerToken } = await ownerActor();
    const ownerOtherToken = await extraSession(owner.id); // owner's second device
    const target = await seedUser();
    const targetMembership = await seedMembership(target.id, org.id, "ADMIN");
    const targetToken = await seedSessionFor(target.id);

    const req = buildRequest("/api/team/transfer-ownership", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ membershipId: targetMembership.id }),
    });
    const res = await callRoute(transferPOST, req, { scopeHeaders: authHeaders(ownerToken, org.id, uniqueIp()) });
    expect(res.status).toBe(200);

    // Roles swapped.
    const ownerRow = await db.membership.findUnique({ where: { userId_orgId: { userId: owner.id, orgId: org.id } } });
    const targetRow = await db.membership.findUnique({ where: { userId_orgId: { userId: target.id, orgId: org.id } } });
    expect(ownerRow?.role).toBe("ADMIN");
    expect(targetRow?.role).toBe("OWNER");

    // The former owner's OTHER session died; the acting one survived.
    expect(await db.session.findUnique({ where: { tokenHash: hashToken(ownerOtherToken) } })).toBeNull();
    expect(await db.session.findUnique({ where: { tokenHash: hashToken(ownerToken) } })).not.toBeNull();
    // The new owner's sessions are untouched.
    expect(await db.session.findUnique({ where: { tokenHash: hashToken(targetToken) } })).not.toBeNull();

    const entry = await db.auditEvent.findFirst({
      where: { action: AUDIT_ACTIONS.TEAM_OWNERSHIP_TRANSFER, resourceRef: targetMembership.id },
    });
    expect(entry).not.toBeNull();
    const meta = JSON.parse(entry!.metadata ?? "{}") as { fromUserId: string; toUserId: string; sessionsRevoked: number };
    expect(meta).toMatchObject({ fromUserId: owner.id, toUserId: target.id, sessionsRevoked: 1 });
  });
});
