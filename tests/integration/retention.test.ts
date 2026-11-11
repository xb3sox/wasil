import { describe, expect, it } from "vitest";
import { runRetentionSweep } from "@/lib/server/retention";
import { db } from "@/lib/db";
import { seedAgent, seedOrg, uniq } from "./helpers";

/**
 * ISSUE-031 integration suite — the data-retention sweeper (QA-7, stretch).
 * Pins src/lib/server/retention.ts:49-125, run DIRECTLY (no timer injection
 * needed — the cutoffs are computed from Date.now() per run, so rows are aged
 * via explicit createdAt/lastMessageAt):
 *  - per-org cutoff: org A (dataRetentionDays=30) loses conversations (with
 *    message CASCADE), leads, appointment requests, contacts and usage records
 *    past its cutoff; its fresh rows survive;
 *  - tenant-scoped retention: org B keeps the SAME aged rows because its
 *    default retention (180d) puts them inside its window;
 *  - the sweep is idempotent — a second run is a zero-count no-op and the DB
 *    state is unchanged.
 *
 * Global counters are deterministic: no other suite seeds rows older than the
 * default 180-day cutoff (quota.test.ts's 92-day-old usage rows stay inside
 * it), and no sessions/invites/email tokens are expired by more than the
 * hygiene windows.
 */

const DAY = 24 * 3600 * 1000;

async function agedRows(orgId: string, agentId: string) {
  const cutoffAged = new Date(Date.now() - 40 * DAY); // older than org A's 30d window
  const conv = await db.conversation.create({
    data: {
      orgId, agentId, channel: "WIDGET", status: "AI_HANDLING", handlingMode: "AI",
      createdAt: cutoffAged, lastMessageAt: cutoffAged,
    },
  });
  const message = await db.message.create({
    data: { conversationId: conv.id, orgId, senderType: "VISITOR", content: "aged message", createdAt: cutoffAged },
  });
  const lead = await db.lead.create({ data: { orgId, name: uniq("AgedLead"), createdAt: cutoffAged } });
  const appt = await db.appointmentRequest.create({
    data: { orgId, service: uniq("AgedService"), preferredDate: "2020-01-01", preferredTime: "10:00", createdAt: cutoffAged },
  });
  const contact = await db.contact.create({ data: { orgId, phone: "0500000001", createdAt: cutoffAged } });
  await db.usageRecord.create({
    data: { orgId, agentId, operation: "CHAT", billableUnits: 1, createdAt: cutoffAged },
  });
  return { convId: conv.id, messageId: message.id, leadId: lead.id, apptId: appt.id, contactId: contact.id };
}

async function freshRows(orgId: string, agentId: string) {
  const conv = await db.conversation.create({
    data: { orgId, agentId, channel: "WIDGET", status: "AI_HANDLING", handlingMode: "AI" },
  });
  const message = await db.message.create({
    data: { conversationId: conv.id, orgId, senderType: "VISITOR", content: "fresh message" },
  });
  const lead = await db.lead.create({ data: { orgId, name: uniq("FreshLead") } });
  const appt = await db.appointmentRequest.create({
    data: { orgId, service: uniq("FreshService"), preferredDate: "2030-01-01", preferredTime: "11:00" },
  });
  const contact = await db.contact.create({ data: { orgId, phone: "0500000002" } });
  await db.usageRecord.create({ data: { orgId, agentId, operation: "CHAT", billableUnits: 1 } });
  return { convId: conv.id, messageId: message.id, leadId: lead.id, apptId: appt.id, contactId: contact.id };
}

describe("runRetentionSweep (retention.ts) — per-org PDPL retention", () => {
  it("deletes rows past each org's dataRetentionDays, keeps fresh + other-org rows, and is idempotent", async () => {
    // Org A: aggressive 30-day retention. Org B: default 180 days.
    const orgA = await seedOrg({ plan: "STARTER" });
    await db.organization.update({ where: { id: orgA.id }, data: { dataRetentionDays: 30 } });
    const agentA = await seedAgent(orgA.id);
    const orgB = await seedOrg({ plan: "STARTER" });
    const agentB = await seedAgent(orgB.id);

    const aAged = await agedRows(orgA.id, agentA.id);
    const aFresh = await freshRows(orgA.id, agentA.id);
    // Org B's aged rows sit INSIDE its 180-day window — the same 40-day age
    // that expires them for org A must NOT touch org B (retention is per-tenant).
    const bAged = await agedRows(orgB.id, agentB.id);

    // TQ-5 (r3): the cutoff is `lt` — a conversation 2s OLDER than org A's
    // 30d cutoff purges, one 60s INSIDE the window survives (margins keep
    // this deterministic against seed→sweep latency).
    const boundaryOld = await db.conversation.create({
      data: {
        orgId: orgA.id, agentId: agentA.id, channel: "WIDGET", status: "AI_HANDLING", handlingMode: "AI",
        createdAt: new Date(Date.now() - 30 * DAY - 2_000), lastMessageAt: new Date(Date.now() - 30 * DAY - 2_000),
      },
    });
    const boundaryNew = await db.conversation.create({
      data: {
        orgId: orgA.id, agentId: agentA.id, channel: "WIDGET", status: "AI_HANDLING", handlingMode: "AI",
        createdAt: new Date(Date.now() - 30 * DAY + 60_000), lastMessageAt: new Date(Date.now() - 30 * DAY + 60_000),
      },
    });

    const result1 = await runRetentionSweep();
    expect(result1).toMatchObject({
      conversations: 2, // aged + boundaryOld (boundaryNew survives)
      leads: 1,
      appointments: 1,
      contacts: 1,
      usageRecords: 1,
      emailTokens: 0,
      sessions: 0,
      invitesExpired: 0,
    });

    // Org A: aged rows gone (messages cascaded), fresh rows intact.
    expect(await db.conversation.findUnique({ where: { id: aAged.convId } })).toBeNull();
    expect(await db.message.findUnique({ where: { id: aAged.messageId } })).toBeNull(); // cascade
    expect(await db.lead.findUnique({ where: { id: aAged.leadId } })).toBeNull();
    expect(await db.appointmentRequest.findUnique({ where: { id: aAged.apptId } })).toBeNull();
    expect(await db.contact.findUnique({ where: { id: aAged.contactId } })).toBeNull();
    expect(await db.usageRecord.count({ where: { orgId: orgA.id } })).toBe(1); // fresh only

    expect(await db.message.findUnique({ where: { id: aFresh.messageId } })).not.toBeNull();
    expect(await db.conversation.findUnique({ where: { id: aFresh.convId } })).not.toBeNull();
    expect(await db.lead.findUnique({ where: { id: aFresh.leadId } })).not.toBeNull();
    expect(await db.appointmentRequest.findUnique({ where: { id: aFresh.apptId } })).not.toBeNull();
    expect(await db.contact.findUnique({ where: { id: aFresh.contactId } })).not.toBeNull();

    // TQ-5: strict-lt boundary semantics.
    expect(await db.conversation.findUnique({ where: { id: boundaryOld.id } })).toBeNull();
    expect(await db.conversation.findUnique({ where: { id: boundaryNew.id } })).not.toBeNull();

    // Org B untouched — including its aged rows.
    expect(await db.conversation.findUnique({ where: { id: bAged.convId } })).not.toBeNull();
    expect(await db.message.findUnique({ where: { id: bAged.messageId } })).not.toBeNull();
    expect(await db.lead.findUnique({ where: { id: bAged.leadId } })).not.toBeNull();
    expect(await db.contact.findUnique({ where: { id: bAged.contactId } })).not.toBeNull();

    // Second run: a zero-count no-op — deletes are cutoff-keyed, never re-firing.
    const result2 = await runRetentionSweep();
    expect(result2).toMatchObject({
      conversations: 0,
      leads: 0,
      appointments: 0,
      contacts: 0,
      usageRecords: 0,
      sessions: 0,
      invitesExpired: 0,
    });
    expect(await db.usageRecord.count({ where: { orgId: orgA.id } })).toBe(1);
    expect(await db.conversation.findUnique({ where: { id: aFresh.convId } })).not.toBeNull();
    expect(await db.conversation.findUnique({ where: { id: bAged.convId } })).not.toBeNull();
  });
});
