import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { GET as overviewGET } from "@/app/api/analytics/overview/route";
import type { AnalyticsOverview } from "@/lib/types";
import {
  authHeaders,
  buildRequest,
  callRoute,
  jsonOf,
  seedAgent,
  seedMembership,
  seedOrg,
  seedSessionFor,
  seedUser,
  uniq,
  uniqueIp,
} from "./helpers";

/**
 * ISSUE-123 — analytics-truth pins. Every new overview block is computed
 * from seeded rows with EXPLICIT timestamps, so each assertion pins one
 * semantic rule, not just a number:
 *
 *   responseTime  — cohort = conversations created in range; greeting-before-
 *                   question excluded (strict-after rule); unanswered threads
 *                   unmeasured; PLAYGROUND excluded; old cohorts excluded;
 *                   avg + median math; cross-org isolation.
 *   groundedAnswers — cited / empty-citations / null-meta / MALFORMED-meta
 *                   (json_valid guard must not 500) / PLAYGROUND excluded.
 *   appointmentsByStatus — funnel order + zero-fill + reconciliation with
 *                   totals.appointments; PLAYGROUND + out-of-range excluded.
 *   staff          — replies exclude NOTE + out-of-range; assignedOpen
 *                   excludes RESOLVED; zero-activity members visible; sort.
 */

const NOW = Date.now();
const ago = (secs: number) => new Date(NOW - secs * 1000);
const DAYS = 24 * 3600;

async function mkConv(
  orgId: string,
  agentId: string,
  opts: { channel?: string; at?: Date; status?: string; assignedUserId?: string } = {},
) {
  return db.conversation.create({
    data: {
      orgId,
      agentId,
      channel: opts.channel ?? "WIDGET",
      status: opts.status ?? "AI_HANDLING",
      ...(opts.assignedUserId ? { assignedUserId: opts.assignedUserId } : {}),
      createdAt: opts.at ?? ago(600),
      lastMessageAt: opts.at ?? ago(600),
    },
  });
}

async function mkMsg(
  convId: string,
  orgId: string,
  data: { senderType: string; senderRef?: string; meta?: string | null; at: Date },
) {
  return db.message.create({
    data: {
      conversationId: convId,
      orgId,
      senderType: data.senderType,
      senderRef: data.senderRef ?? null,
      content: "رسالة اختبار",
      meta: data.meta ?? null,
      createdAt: data.at,
    },
  });
}

async function mkAppt(
  orgId: string,
  conversationId: string,
  opts: { status?: string; at?: Date } = {},
) {
  return db.appointmentRequest.create({
    data: {
      orgId,
      conversationId,
      service: uniq("خدمة"),
      preferredDate: "2026-12-01",
      preferredTime: "10:00",
      status: opts.status ?? "REQUESTED",
      createdAt: opts.at ?? ago(600),
    },
  });
}

async function overviewFor(token: string, orgId: string) {
  const res = await callRoute(
    overviewGET,
    buildRequest("/api/analytics/overview?range=7d", { method: "GET" }),
    { scopeHeaders: authHeaders(token, orgId, uniqueIp()), params: {} },
  );
  expect(res.status).toBe(200);
  return jsonOf<AnalyticsOverview>(res);
}

/** Standard fixture: org + ADMIN caller + session + agent. */
async function fixture(role = "ADMIN") {
  const org = await seedOrg({ plan: "BUSINESS" });
  const user = await seedUser();
  await seedMembership(user.id, org.id, role);
  const token = await seedSessionFor(user.id);
  const agent = await seedAgent(org.id);
  return { org, user, token, agent };
}

describe("ISSUE-123 analytics truth — responseTime (FRT)", () => {
  it("measures first visitor message → first reply AFTER it (greeting excluded), with avg + median", async () => {
    const { org, token, agent } = await fixture();

    // A: AI greeting precedes the question — FRT must be 30s, not 39s/1s.
    const a = await mkConv(org.id, agent.id, { at: ago(3600) });
    await mkMsg(a.id, org.id, { senderType: "AI", at: ago(3599) }); // greeting
    await mkMsg(a.id, org.id, { senderType: "VISITOR", at: ago(3590) });
    await mkMsg(a.id, org.id, { senderType: "AI", at: ago(3560) }); // reply +30s

    // B: asked, never answered → unmeasured (no fake 0s).
    const b = await mkConv(org.id, agent.id, { at: ago(3600) });
    await mkMsg(b.id, org.id, { senderType: "VISITOR", at: ago(3595) });

    // C: staff (AGENT) reply counts the same as an AI reply — 70s.
    const staff = await seedUser();
    const c = await mkConv(org.id, agent.id, { at: ago(3600) });
    await mkMsg(c.id, org.id, { senderType: "VISITOR", at: ago(3595) });
    await mkMsg(c.id, org.id, { senderType: "AGENT", senderRef: staff.id, at: ago(3525) });

    // F: slow thread — 150s.
    const f = await mkConv(org.id, agent.id, { at: ago(3600) });
    await mkMsg(f.id, org.id, { senderType: "VISITOR", at: ago(3595) });
    await mkMsg(f.id, org.id, { senderType: "AI", at: ago(3445) });

    // D: PLAYGROUND — excluded entirely.
    const d = await mkConv(org.id, agent.id, { channel: "PLAYGROUND", at: ago(3600) });
    await mkMsg(d.id, org.id, { senderType: "VISITOR", at: ago(3595) });
    await mkMsg(d.id, org.id, { senderType: "AI", at: ago(3593) });

    // E: created 40 days ago — outside the 7d cohort.
    const e = await mkConv(org.id, agent.id, { at: ago(40 * DAYS) });
    await mkMsg(e.id, org.id, { senderType: "VISITOR", at: ago(40 * DAYS) });
    await mkMsg(e.id, org.id, { senderType: "AI", at: ago(40 * DAYS + 2) });

    // Cross-org noise: a second org's fast thread must stay invisible.
    const org2 = await seedOrg();
    const agent2 = await seedAgent(org2.id);
    const x = await mkConv(org2.id, agent2.id, { at: ago(3600) });
    await mkMsg(x.id, org2.id, { senderType: "VISITOR", at: ago(3595) });
    await mkMsg(x.id, org2.id, { senderType: "AI", at: ago(3590) });

    const body = await overviewFor(token, org.id);
    expect(body.responseTime).toEqual({
      avgSeconds: 83.3, // (30 + 70 + 150) / 3
      medianSeconds: 70,
      measured: 3,
    });
  });

  it("renders honest nulls when nothing in range was ever answered", async () => {
    const { org, token, agent } = await fixture();
    const b = await mkConv(org.id, agent.id, { at: ago(120) });
    await mkMsg(b.id, org.id, { senderType: "VISITOR", at: ago(110) });

    const body = await overviewFor(token, org.id);
    expect(body.responseTime).toEqual({ avgSeconds: null, medianSeconds: null, measured: 0 });
  });
});

describe("ISSUE-123 analytics truth — groundedAnswers", () => {
  it("counts cited vs empty vs null vs malformed meta, PLAYGROUND excluded", async () => {
    const { org, token, agent } = await fixture();

    const g = await mkConv(org.id, agent.id, { at: ago(3600) });
    await mkMsg(g.id, org.id, { senderType: "AI", meta: '{"citations":[{"id":"c1","title":"مصدر"}]}', at: ago(3500) });
    await mkMsg(g.id, org.id, { senderType: "AI", meta: '{"citations":[]}', at: ago(3400) });
    await mkMsg(g.id, org.id, { senderType: "AI", meta: null, at: ago(3300) });
    // Malformed JSON meta: json_valid guard must count it ungrounded, not 500.
    await mkMsg(g.id, org.id, { senderType: "AI", meta: "ليس JSON {", at: ago(3200) });
    // Visitor messages never enter the AI-answer denominator.
    await mkMsg(g.id, org.id, { senderType: "VISITOR", at: ago(3600) });

    const p = await mkConv(org.id, agent.id, { channel: "PLAYGROUND", at: ago(3600) });
    await mkMsg(p.id, org.id, { senderType: "AI", meta: '{"citations":[{"id":"c2"}]}', at: ago(3500) });

    const body = await overviewFor(token, org.id);
    expect(body.groundedAnswers).toEqual({ total: 4, grounded: 1, ungrounded: 3, ratePct: 25 });
  });

  it("ratePct is null at zero AI answers (no fake 0%)", async () => {
    const { org, token, agent } = await fixture();
    const g = await mkConv(org.id, agent.id, { at: ago(600) });
    await mkMsg(g.id, org.id, { senderType: "VISITOR", at: ago(500) });

    const body = await overviewFor(token, org.id);
    expect(body.groundedAnswers).toEqual({ total: 0, grounded: 0, ungrounded: 0, ratePct: null });
  });
});

describe("ISSUE-123 analytics truth — staff table", () => {
  it("replies exclude NOTE and out-of-range; assignedOpen excludes RESOLVED; zero members visible", async () => {
    const { org, user: admin, token, agent } = await fixture();

    const support = await seedUser();
    await seedMembership(support.id, org.id, "SUPPORT_AGENT");
    const viewer = await seedUser();
    await seedMembership(viewer.id, org.id, "VIEWER");

    const p = await mkConv(org.id, agent.id, { at: ago(3600), assignedUserId: admin.id });
    const q = await mkConv(org.id, agent.id, { at: ago(3600) });
    // RESOLVED + assigned → not an open workload.
    const r = await mkConv(org.id, agent.id, { at: ago(3600), status: "RESOLVED", assignedUserId: admin.id });
    // WAITING + assigned to support → open workload for support.
    const s = await mkConv(org.id, agent.id, { at: ago(3600), status: "WAITING", assignedUserId: support.id });

    await mkMsg(p.id, org.id, { senderType: "AGENT", senderRef: admin.id, at: ago(3400) });
    await mkMsg(q.id, org.id, { senderType: "AGENT", senderRef: admin.id, at: ago(3300) });
    // Internal note — never a customer reply.
    await mkMsg(p.id, org.id, { senderType: "NOTE", senderRef: admin.id, at: ago(3350) });
    // Out-of-range staff reply — excluded.
    await mkMsg(r.id, org.id, { senderType: "AGENT", senderRef: admin.id, at: ago(40 * DAYS) });
    // A reply from a foreign org's user must not leak a row (no membership here).
    const foreign = await seedUser();
    await mkMsg(s.id, org.id, { senderType: "AGENT", senderRef: foreign.id, at: ago(3200) });

    const body = await overviewFor(token, org.id);
    const rows = body.staff ?? [];
    expect(rows).toHaveLength(3); // admin, support, viewer — zeros stay visible

    const adminRow = rows.find((r2) => r2.userId === admin.id);
    expect(adminRow).toMatchObject({ replies: 2, conversations: 2, assignedOpen: 1, role: "ADMIN" });
    const supportRow = rows.find((r2) => r2.userId === support.id);
    expect(supportRow).toMatchObject({ replies: 0, conversations: 0, assignedOpen: 1 });
    const viewerRow = rows.find((r2) => r2.userId === viewer.id);
    expect(viewerRow).toMatchObject({ replies: 0, conversations: 0, assignedOpen: 0 });
    // Replies-desc sort puts the active member first.
    expect(rows[0].userId).toBe(admin.id);
    // The foreign replier is NOT a member row.
    expect(rows.some((r2) => r2.userId === foreign.id)).toBe(false);
  });

  it("workspace with no activity renders zero rows for its members", async () => {
    const { org, token } = await fixture();
    const body = await overviewFor(token, org.id);
    expect(body.staff).toEqual([
      expect.objectContaining({ role: "ADMIN", replies: 0, conversations: 0, assignedOpen: 0 }),
    ]);
  });
});

describe("ISSUE-123 analytics truth — appointment funnel", () => {
  it("is zero-filled in funnel order and reconciles with totals.appointments", async () => {
    const { org, token, agent } = await fixture();

    const c1 = await mkConv(org.id, agent.id, { at: ago(3600) });
    const c2 = await mkConv(org.id, agent.id, { channel: "PLAYGROUND", at: ago(3600) });

    await mkAppt(org.id, c1.id, { status: "REQUESTED" });
    await mkAppt(org.id, c1.id, { status: "REQUESTED" });
    await mkAppt(org.id, c1.id, { status: "CONFIRMED" });
    await mkAppt(org.id, c1.id, { status: "COMPLETED" });
    await mkAppt(org.id, c1.id, { status: "CANCELLED" });
    // PLAYGROUND-attached + out-of-range requests never enter the funnel.
    await mkAppt(org.id, c2.id, { status: "REQUESTED" });
    await mkAppt(org.id, c1.id, { status: "REQUESTED", at: ago(40 * DAYS) });

    const body = await overviewFor(token, org.id);
    expect(body.appointmentsByStatus).toEqual([
      { status: "REQUESTED", count: 2 },
      { status: "CONFIRMED", count: 1 },
      { status: "COMPLETED", count: 1 },
      { status: "CANCELLED", count: 1 },
      { status: "REJECTED", count: 0 },
    ]);
    const sum = (body.appointmentsByStatus ?? []).reduce((n, s) => n + s.count, 0);
    expect(sum).toBe(body.totals.appointments);
    expect(body.totals.appointments).toBe(5);
  });
});
