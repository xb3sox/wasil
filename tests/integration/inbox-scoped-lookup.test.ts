import { describe, expect, it } from "vitest";
import { GET as leadsGET } from "@/app/api/leads/route";
import { GET as appointmentsGET } from "@/app/api/appointments/route";
import { db } from "@/lib/db";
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
 * ISSUE-046.5 — inbox details-pane fan-out.
 *
 * GET /api/leads and GET /api/appointments accept ?conversationId= (trimmed,
 * capped at 64 chars — same hygiene as the other query params) so the inbox
 * details pane requests a server-scoped page for the selected conversation
 * instead of fetching the full org list and filtering client-side.
 *
 * Pins:
 *  - the scoped lookup returns ONLY rows linked to the requested conversation
 *    AND only the caller's org rows (orgId stays in the where-clause);
 *  - cross-org conversation ids match nothing (no existence leak either way);
 *  - omitting the param keeps the pre-change contract exactly: unfiltered
 *    org-wide page in the take+1 envelope ({ leads | appointments, hasMore }).
 */

type LeadEnvelope = { leads: { id: string; orgId: string; conversationId: string | null }[]; hasMore: boolean };
type ApptEnvelope = { appointments: { id: string; orgId: string; conversationId: string | null }[]; hasMore: boolean };

describe("GET /api/leads?conversationId= — server-scoped lookup (ISSUE-046.5)", () => {
  it("returns only the caller's org rows linked to the requested conversation", async () => {
    const orgA = await seedOrg();
    const userA = await seedUser();
    await seedMembership(userA.id, orgA.id, "SUPPORT_AGENT");
    const token = await seedSessionFor(userA.id);
    const agentA = await seedAgent(orgA.id);
    const convA = await seedConversation(orgA.id, agentA.id, hashToken(newToken()), uniq("visitor"));
    const leadA = await db.lead.create({ data: { orgId: orgA.id, name: uniq("Lead"), conversationId: convA.id } });
    // Same-org rows that must NOT survive the scoped filter:
    await db.lead.create({ data: { orgId: orgA.id, name: uniq("Lead") } }); // unlinked
    const convA2 = await seedConversation(orgA.id, agentA.id, hashToken(newToken()), uniq("visitor"));
    await db.lead.create({ data: { orgId: orgA.id, name: uniq("Lead"), conversationId: convA2.id } });
    // Cross-org row: orgB's lead is linked to orgB's own conversation.
    const orgB = await seedOrg();
    const agentB = await seedAgent(orgB.id);
    const convB = await seedConversation(orgB.id, agentB.id, hashToken(newToken()), uniq("visitor"));
    await db.lead.create({ data: { orgId: orgB.id, name: uniq("Lead"), conversationId: convB.id } });

    const res = await callRoute(
      leadsGET,
      buildRequest(`/api/leads?conversationId=${convA.id}`),
      { scopeHeaders: authHeaders(token, orgA.id, uniqueIp()) },
    );
    expect(res.status).toBe(200);
    const body = await jsonOf<LeadEnvelope>(res);
    expect(body.hasMore).toBe(false);
    expect(body.leads.map((l) => l.id)).toEqual([leadA.id]);
    expect(body.leads[0].conversationId).toBe(convA.id);
    expect(body.leads[0].orgId).toBe(orgA.id);
  });

  it("another org's conversation id matches nothing — no cross-tenant rows leak", async () => {
    const orgA = await seedOrg();
    const userA = await seedUser();
    await seedMembership(userA.id, orgA.id, "SUPPORT_AGENT");
    const token = await seedSessionFor(userA.id);
    await db.lead.create({ data: { orgId: orgA.id, name: uniq("Lead") } });
    const orgB = await seedOrg();
    const agentB = await seedAgent(orgB.id);
    const convB = await seedConversation(orgB.id, agentB.id, hashToken(newToken()), uniq("visitor"));
    await db.lead.create({ data: { orgId: orgB.id, name: uniq("Lead"), conversationId: convB.id } });

    const res = await callRoute(
      leadsGET,
      buildRequest(`/api/leads?conversationId=${convB.id}`),
      { scopeHeaders: authHeaders(token, orgA.id, uniqueIp()) },
    );
    expect(res.status).toBe(200);
    const body = await jsonOf<LeadEnvelope>(res);
    expect(body.leads).toEqual([]);
    expect(body.hasMore).toBe(false);
  });

  it("without the param the contract is unchanged: org-wide page in the take+1 envelope", async () => {
    const orgA = await seedOrg();
    const userA = await seedUser();
    await seedMembership(userA.id, orgA.id, "SUPPORT_AGENT");
    const token = await seedSessionFor(userA.id);
    const agentA = await seedAgent(orgA.id);
    const convA = await seedConversation(orgA.id, agentA.id, hashToken(newToken()), uniq("visitor"));
    const linked = await db.lead.create({ data: { orgId: orgA.id, name: uniq("Lead"), conversationId: convA.id } });
    const unlinked = await db.lead.create({ data: { orgId: orgA.id, name: uniq("Lead") } });
    await db.lead.create({ data: { orgId: orgA.id, name: uniq("Lead"), status: "QUALIFIED" } });
    const orgB = await seedOrg();
    await db.lead.create({ data: { orgId: orgB.id, name: uniq("Lead") } });

    const res = await callRoute(leadsGET, buildRequest("/api/leads"), {
      scopeHeaders: authHeaders(token, orgA.id, uniqueIp()),
    });
    expect(res.status).toBe(200);
    const body = await jsonOf<LeadEnvelope>(res);
    // Envelope intact — `hasMore` present and boolean (take+1 probe, sliced page).
    expect(typeof body.hasMore).toBe("boolean");
    expect(body.hasMore).toBe(false);
    // Unfiltered within the org: linked AND unlinked rows all come back.
    const ids = body.leads.map((l) => l.id);
    expect(ids).toContain(linked.id);
    expect(ids).toContain(unlinked.id);
    expect(body.leads.every((l) => l.orgId === orgA.id)).toBe(true);

    // Hygiene: a whitespace-only param trims to "" → treated as absent, no filter.
    const ws = await callRoute(leadsGET, buildRequest("/api/leads?conversationId=%20%20"), {
      scopeHeaders: authHeaders(token, orgA.id, uniqueIp()),
    });
    expect(ws.status).toBe(200);
    const wsBody = await jsonOf<LeadEnvelope>(ws);
    expect(wsBody.leads.map((l) => l.id)).toEqual(ids);
  });
});

describe("GET /api/appointments?conversationId= — server-scoped lookup (ISSUE-046.5)", () => {
  it("returns only the caller's org rows linked to the requested conversation", async () => {
    const orgA = await seedOrg();
    const userA = await seedUser();
    await seedMembership(userA.id, orgA.id, "SUPPORT_AGENT");
    const token = await seedSessionFor(userA.id);
    const agentA = await seedAgent(orgA.id);
    const convA = await seedConversation(orgA.id, agentA.id, hashToken(newToken()), uniq("visitor"));
    const apptA = await db.appointmentRequest.create({
      data: { orgId: orgA.id, service: uniq("Svc"), preferredDate: "2026-03-01", preferredTime: "10:30", conversationId: convA.id },
    });
    await db.appointmentRequest.create({
      data: { orgId: orgA.id, service: uniq("Svc"), preferredDate: "2026-03-02", preferredTime: "11:00" },
    });
    const orgB = await seedOrg();
    const agentB = await seedAgent(orgB.id);
    const convB = await seedConversation(orgB.id, agentB.id, hashToken(newToken()), uniq("visitor"));
    await db.appointmentRequest.create({
      data: { orgId: orgB.id, service: uniq("Svc"), preferredDate: "2026-03-03", preferredTime: "12:00", conversationId: convB.id },
    });

    const res = await callRoute(
      appointmentsGET,
      buildRequest(`/api/appointments?conversationId=${convA.id}`),
      { scopeHeaders: authHeaders(token, orgA.id, uniqueIp()) },
    );
    expect(res.status).toBe(200);
    const body = await jsonOf<ApptEnvelope>(res);
    expect(body.hasMore).toBe(false);
    expect(body.appointments.map((a) => a.id)).toEqual([apptA.id]);
    expect(body.appointments[0].conversationId).toBe(convA.id);
    expect(body.appointments[0].orgId).toBe(orgA.id);

    // Cross-org conversation id from orgA's session → nothing (org scoping holds).
    const leak = await callRoute(
      appointmentsGET,
      buildRequest(`/api/appointments?conversationId=${convB.id}`),
      { scopeHeaders: authHeaders(token, orgA.id, uniqueIp()) },
    );
    expect(leak.status).toBe(200);
    expect((await jsonOf<ApptEnvelope>(leak)).appointments).toEqual([]);
  });

  it("without the param the contract is unchanged: org-wide page in the take+1 envelope", async () => {
    const orgA = await seedOrg();
    const userA = await seedUser();
    await seedMembership(userA.id, orgA.id, "SUPPORT_AGENT");
    const token = await seedSessionFor(userA.id);
    const agentA = await seedAgent(orgA.id);
    const convA = await seedConversation(orgA.id, agentA.id, hashToken(newToken()), uniq("visitor"));
    const linked = await db.appointmentRequest.create({
      data: { orgId: orgA.id, service: uniq("Svc"), preferredDate: "2026-03-01", preferredTime: "10:30", conversationId: convA.id },
    });
    const unlinked = await db.appointmentRequest.create({
      data: { orgId: orgA.id, service: uniq("Svc"), preferredDate: "2026-03-02", preferredTime: "11:00", status: "CONFIRMED" },
    });
    await db.appointmentRequest.create({
      data: { orgId: orgA.id, service: uniq("Svc"), preferredDate: "2026-03-03", preferredTime: "12:00" },
    });
    const orgB = await seedOrg();
    await db.appointmentRequest.create({
      data: { orgId: orgB.id, service: uniq("Svc"), preferredDate: "2026-03-04", preferredTime: "13:00" },
    });

    const res = await callRoute(appointmentsGET, buildRequest("/api/appointments"), {
      scopeHeaders: authHeaders(token, orgA.id, uniqueIp()),
    });
    expect(res.status).toBe(200);
    const body = await jsonOf<ApptEnvelope>(res);
    expect(typeof body.hasMore).toBe("boolean");
    expect(body.hasMore).toBe(false);
    const ids = body.appointments.map((a) => a.id);
    expect(ids).toContain(linked.id);
    expect(ids).toContain(unlinked.id);
    expect(body.appointments.every((a) => a.orgId === orgA.id)).toBe(true);
  });
});
