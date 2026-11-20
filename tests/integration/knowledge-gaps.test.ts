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
  uniqueIp,
} from "./helpers";

/**
 * ISSUE-125 — knowledge-gap mining integration pins. Every rule is computed
 * from seeded rows with EXPLICIT timestamps through the real overview route:
 *
 *   signals        — ungrounded delivered answer → gap carrying the preceding
 *                    VISITOR question; INSUFFICIENT_INFO meta → escalated
 *                    signal (even when the reply somehow carried citations —
 *                    OR branch); cited non-escalated answers → NOT gaps.
 *   exclusions     — FAILED partial replies (delivery failure ≠ knowledge
 *                    failure; also excluded from the groundedAnswers
 *                    denominator, R-1 review F2), PLAYGROUND threads,
 *                    out-of-range cohorts, greeting-like AI rows (no
 *                    preceding visitor message), cross-org rows.
 *   grouping       — orthographic variants of one question merge into a
 *                    single ranked item (most-recent variant displayed).
 *   access         — VIEWER reads analytics (same gate as every metric).
 */

const NOW = Date.now();
const ago = (secs: number) => new Date(NOW - secs * 1000);
const DAYS = 24 * 3600;

async function mkConv(
  orgId: string,
  agentId: string,
  opts: { channel?: string; at?: Date; status?: string } = {},
) {
  return db.conversation.create({
    data: {
      orgId,
      agentId,
      channel: opts.channel ?? "WIDGET",
      status: opts.status ?? "AI_HANDLING",
      createdAt: opts.at ?? ago(3600),
      lastMessageAt: opts.at ?? ago(3600),
    },
  });
}

async function mkMsg(
  convId: string,
  orgId: string,
  data: { senderType: string; content: string; meta?: string | null; at: Date; deliveryStatus?: string },
) {
  return db.message.create({
    data: {
      conversationId: convId,
      orgId,
      senderType: data.senderType,
      content: data.content,
      deliveryStatus: data.deliveryStatus ?? "SENT",
      meta: data.meta !== undefined ? data.meta : null,
      createdAt: data.at,
    },
  });
}

async function fixture(role = "ADMIN") {
  const org = await seedOrg();
  const user = await seedUser();
  await seedMembership(user.id, org.id, role);
  const token = await seedSessionFor(user.id);
  const agent = await seedAgent(org.id);
  return { org, user, token, agent };
}

async function overviewFor(token: string, orgId: string, range = "7d") {
  const res = await callRoute(
    overviewGET,
    buildRequest(`/api/analytics/overview?range=${range}`, { method: "GET" }),
    { scopeHeaders: authHeaders(token, orgId, uniqueIp()), params: {} },
  );
  expect(res.status).toBe(200);
  return jsonOf<AnalyticsOverview>(res);
}

const UNCITED = JSON.stringify({ citations: [], tokens: 10 });
const CITED = JSON.stringify({ citations: [{ sourceId: "s1", title: "مصدر", idx: 0, score: 0.5 }], tokens: 10 });
const ESCALATED_GAP = JSON.stringify({ citations: [], tokens: 10, escalationReason: "INSUFFICIENT_INFO" });

describe("ISSUE-125 knowledge-gap mining — signals", () => {
  it("an ungrounded delivered answer surfaces its preceding visitor question", async () => {
    const { org, token, agent } = await fixture();
    const conv = await mkConv(org.id, agent.id);
    await mkMsg(conv.id, org.id, { senderType: "VISITOR", content: "هل عندكم بطاقات هدايا؟", at: ago(3500) });
    await mkMsg(conv.id, org.id, { senderType: "AI", content: "رد بلا مصدر", meta: UNCITED, at: ago(3400) });

    const data = await overviewFor(token, org.id);
    expect(data.knowledgeGaps?.items).toHaveLength(1);
    const g = data.knowledgeGaps!.items[0];
    expect(g.question).toBe("هل عندكم بطاقات هدايا؟");
    expect(g.count).toBe(1);
    expect(g.ungrounded).toBe(1);
    expect(g.escalated).toBe(0);
    expect(g.conversationId).toBe(conv.id);
  });

  it("INSUFFICIENT_INFO meta is the escalated signal — even when the reply carried citations (OR branch)", async () => {
    const { org, token, agent } = await fixture();
    const conv = await mkConv(org.id, agent.id);
    await mkMsg(conv.id, org.id, { senderType: "VISITOR", content: "وش رقم السجل التجاري؟", at: ago(3500) });
    // Cited yet the model declared insufficient info — the model's own
    // declaration is the strong signal.
    await mkMsg(conv.id, org.id, {
      senderType: "AI",
      content: "رد مُستند لكن ناقص",
      meta: JSON.stringify({ citations: [{ sourceId: "s1", title: "مصدر", idx: 0, score: 0.5 }], tokens: 10, escalationReason: "INSUFFICIENT_INFO" }),
      at: ago(3400),
    });

    const data = await overviewFor(token, org.id);
    expect(data.knowledgeGaps?.items).toHaveLength(1);
    expect(data.knowledgeGaps!.items[0].escalated).toBe(1);
    expect(data.knowledgeGaps!.items[0].ungrounded).toBe(0);
  });

  it("a cited, non-escalated answer is NOT a gap", async () => {
    const { org, token, agent } = await fixture();
    const conv = await mkConv(org.id, agent.id);
    await mkMsg(conv.id, org.id, { senderType: "VISITOR", content: "كم سعر الشحن؟", at: ago(3500) });
    await mkMsg(conv.id, org.id, { senderType: "AI", content: "رد موثق", meta: CITED, at: ago(3400) });

    const data = await overviewFor(token, org.id);
    expect(data.knowledgeGaps?.items).toHaveLength(0);
    expect(data.groundedAnswers?.total).toBe(1);
    expect(data.groundedAnswers?.ungrounded).toBe(0);
  });
});

describe("ISSUE-125 knowledge-gap mining — exclusions", () => {
  it("FAILED partial replies are neither gaps nor grounded-denominator rows (R-1 review F2)", async () => {
    const { org, token, agent } = await fixture();
    const conv = await mkConv(org.id, agent.id);
    await mkMsg(conv.id, org.id, { senderType: "VISITOR", content: "سؤال فشل فيه المزود", at: ago(3500) });
    // Mid-stream provider failure: partial text persisted, delivery FAILED,
    // no meta (exactly what chat-engine writes on the error path).
    await mkMsg(conv.id, org.id, { senderType: "AI", content: "نص جــزئي", meta: null, at: ago(3400), deliveryStatus: "FAILED" });

    const data = await overviewFor(token, org.id);
    expect(data.knowledgeGaps?.items).toHaveLength(0);
    // The denominator must not count the failed partial as an "answer" at all.
    expect(data.groundedAnswers?.total).toBe(0);
    expect(data.groundedAnswers?.ratePct).toBeNull();
  });

  it("PLAYGROUND threads and out-of-range cohorts are excluded", async () => {
    const { org, token, agent } = await fixture();
    const pg = await mkConv(org.id, agent.id, { channel: "PLAYGROUND" });
    await mkMsg(pg.id, org.id, { senderType: "VISITOR", content: "سؤال تجريبي داخلي", at: ago(3500) });
    await mkMsg(pg.id, org.id, { senderType: "AI", content: "رد تجريبي", meta: UNCITED, at: ago(3400) });

    const old = await mkConv(org.id, agent.id, { at: ago(40 * DAYS) });
    await mkMsg(old.id, org.id, { senderType: "VISITOR", content: "سؤال قديم جدًا", at: ago(40 * DAYS) });
    await mkMsg(old.id, org.id, { senderType: "AI", content: "رد قديم", meta: UNCITED, at: ago(40 * DAYS - 2) });

    const data = await overviewFor(token, org.id);
    expect(data.knowledgeGaps?.items).toHaveLength(0);
  });

  it("cross-org gap rows stay invisible (tenant isolation)", async () => {
    const { org, token } = await fixture();
    const org2 = await seedOrg();
    const agent2 = await seedAgent(org2.id);
    const conv = await mkConv(org2.id, agent2.id);
    await mkMsg(conv.id, org2.id, { senderType: "VISITOR", content: "سؤال مؤسسة أخرى", at: ago(3500) });
    await mkMsg(conv.id, org2.id, { senderType: "AI", content: "رد", meta: UNCITED, at: ago(3400) });

    const data = await overviewFor(token, org.id);
    expect(data.knowledgeGaps?.items).toHaveLength(0);
  });

  it("a greeting-like AI row with no preceding visitor message is dropped", async () => {
    const { org, token, agent } = await fixture();
    const conv = await mkConv(org.id, agent.id);
    await mkMsg(conv.id, org.id, { senderType: "AI", content: "أهلًا! كيف أخدمك؟", meta: UNCITED, at: ago(3500) });

    const data = await overviewFor(token, org.id);
    expect(data.knowledgeGaps?.items).toHaveLength(0);
  });
});

describe("ISSUE-125 knowledge-gap mining — grouping + access", () => {
  it("orthographic variants merge into one ranked item; the latest variant + thread is displayed", async () => {
    const { org, token, agent } = await fixture();
    const c1 = await mkConv(org.id, agent.id, { at: ago(7200) });
    await mkMsg(c1.id, org.id, { senderType: "VISITOR", content: "هل عندكم بطاقات هدايا إلكترونية؟", at: ago(7100) });
    await mkMsg(c1.id, org.id, { senderType: "AI", content: "رد أول", meta: UNCITED, at: ago(7000) });

    const c2 = await mkConv(org.id, agent.id, { at: ago(3600) });
    await mkMsg(c2.id, org.id, { senderType: "VISITOR", content: "هل عندكم بطاقات هدآيا الكترونيه؟", at: ago(3500) });
    await mkMsg(c2.id, org.id, { senderType: "AI", content: "رد ثانٍ", meta: ESCALATED_GAP, at: ago(3400) });

    const data = await overviewFor(token, org.id);
    expect(data.knowledgeGaps?.items).toHaveLength(1);
    const g = data.knowledgeGaps!.items[0];
    expect(g.count).toBe(2);
    expect(g.escalated).toBe(1);
    expect(g.ungrounded).toBe(1);
    // Most-recent variant/thread wins the display row.
    expect(g.question).toBe("هل عندكم بطاقات هدآيا الكترونيه؟");
    expect(g.conversationId).toBe(c2.id);
  });

  it("VIEWER reads the gaps surface (same analytics gate as every metric)", async () => {
    const { org, token, agent } = await fixture("VIEWER");
    const conv = await mkConv(org.id, agent.id);
    await mkMsg(conv.id, org.id, { senderType: "VISITOR", content: "سؤال الزائر", at: ago(3500) });
    await mkMsg(conv.id, org.id, { senderType: "AI", content: "رد", meta: UNCITED, at: ago(3400) });

    const data = await overviewFor(token, org.id);
    expect(data.knowledgeGaps?.items).toHaveLength(1);
  });
});
