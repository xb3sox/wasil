import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as playgroundPOST } from "@/app/api/agents/[id]/playground/route";
import { POST as widgetMessagePOST } from "@/app/api/widget/[publicId]/message/route";
import { GET as conversationsGET } from "@/app/api/conversations/route";
import { GET as conversationsExportGET } from "@/app/api/conversations/export/route";
import { GET as analyticsOverviewGET } from "@/app/api/analytics/overview/route";
import { GET as agentStatsGET } from "@/app/api/agents/[id]/stats/route";
import { GET as onboardingGET } from "@/app/api/onboarding/route";
import { db } from "@/lib/db";
import { newToken } from "@/lib/server/auth";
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
 * ISSUE-110 phase 1 — PLAYGROUND sandbox isolation, end to end.
 *
 * The playground stays a first-class testing surface (conversations + messages
 * persist, onboarding "testAgent" completes) while every LIVE side effect is
 * suppressed:
 *  - no UsageRecord rows (billing ledger untouched, quota unconsumed)
 *  - no leads / contacts / appointment requests
 *  - no escalations (thread never flips status)
 *  - no notifications, no analytics events, no audit rows
 *  - no custom-action outbound HTTP (webhook integrations stay silent)
 *
 * Read paths exclude PLAYGROUND threads: inbox list (default), CSV export,
 * analytics overview (totals, series, CSAT, topics, agent rows) and agent
 * stats. Suspension + trial-expiration still gate the sandbox; billable quota
 * does not. Live WIDGET turns keep the full side-effect contract (control).
 */

const ai = vi.hoisted(() => ({ runAgentTurn: vi.fn() }));
vi.mock("@/lib/server/ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/ai")>();
  return { ...actual, runAgentTurn: ai.runAgentTurn };
});

beforeEach(() => {
  ai.runAgentTurn.mockReset();
});

interface Frame {
  type: string;
  conversationId?: string;
  text?: string;
  code?: string;
  message?: string;
}

function parseSse(raw: string): Frame[] {
  expect(raw.endsWith("data: [DONE]\n\n")).toBe(true);
  return raw
    .split("\n\n")
    .slice(0, -1)
    .map((chunk) => chunk.slice("data: ".length))
    .filter((payload) => payload !== "[DONE]")
    .map((payload) => JSON.parse(payload) as Frame);
}

/** One full directive-laden reply — LEAD + APPT + ESCALATE in a single turn.
 *  The `done` text carries the FULL reply including directives: the engine
 *  parses directives from the done event's text, not the accumulated deltas. */
function streamDirectiveTurn() {
  ai.runAgentTurn.mockImplementationOnce(() =>
    (async function* () {
      yield { type: "delta", text: "تمام! سأسجل بياناتك\n" };
      yield { type: "delta", text: "[[LEAD]] سارة | 0501112223\n" };
      yield { type: "delta", text: "[[APPT]] استشارة | 2026-12-01 | 10:30\n" };
      yield { type: "delta", text: "[[ESCALATE]]\n" };
      yield {
        type: "done",
        text: "تمام! سأسجل بياناتك\n[[LEAD]] سارة | 0501112223\n[[APPT]] استشارة | 2026-12-01 | 10:30\n[[ESCALATE]]",
        usage: { inputTokens: 50, outputTokens: 80 },
      };
    })(),
  );
}

/** Seeds a user + OWNER membership + session for the given org. */
async function seedOwnerSession(orgId: string) {
  const user = await seedUser();
  await seedMembership(user.id, orgId, "OWNER");
  const token = await seedSessionFor(user.id);
  return { user, token };
}

/** Calls POST /api/agents/[id]/playground with a valid dashboard session. */
async function postPlayground(agentId: string, token: string, orgId: string, message: string) {
  return callRoute(
    playgroundPOST,
    buildRequest(`/api/agents/${agentId}/playground`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message }),
    }),
    { scopeHeaders: authHeaders(token, orgId, uniqueIp()), params: { id: agentId } },
  );
}

/** The agent with captureLead + appointmentBooking ON — maximum side-effect surface. */
async function seedDirectiveAgent(orgId: string) {
  return db.agent.create({
    data: {
      orgId,
      name: uniq("Agent"),
      publicId: `pg_${uniq("pub")}`.replace(/-/g, ""),
      status: "ACTIVE",
      allowedOrigins: "[]",
      actions: JSON.stringify({ captureLead: true, appointmentBooking: true }),
    },
  });
}

describe("playground isolation — a directive-laden test turn leaves every live side effect empty", () => {
  it("persists the conversation + messages but creates NO usage/lead/appointment/escalation/notification/analytics/audit rows", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const agent = await seedDirectiveAgent(org.id);
    const { token } = await seedOwnerSession(org.id);
    streamDirectiveTurn();

    const res = await postPlayground(agent.id, token, org.id, "أريد حجز استشارة، اسمي سارة وجوالي 0501112223");
    expect(res.status).toBe(200);
    const frames = parseSse(await res.text());
    expect(frames[0].type).toBe("meta");
    expect(frames.at(-1)?.type).toBe("done");

    // The test conversation + transcript persist (panel continuity, onboarding).
    const conv = await db.conversation.findFirstOrThrow({ where: { orgId: org.id } });
    expect(conv.channel).toBe("PLAYGROUND");
    const msgs = await db.message.findMany({ where: { conversationId: conv.id }, orderBy: { createdAt: "asc" } });
    expect(msgs.map((m) => m.senderType)).toEqual(["VISITOR", "AI"]);
    expect(msgs[1].content).toContain("سأسجل بياناتك"); // scrubbed directive-free reply

    // ── Every live side effect stays EMPTY ──
    expect(await db.usageRecord.count({ where: { orgId: org.id } })).toBe(0); // billing ledger
    expect(await db.lead.count({ where: { orgId: org.id } })).toBe(0); // no CRM rows
    expect(await db.contact.count({ where: { orgId: org.id } })).toBe(0);
    expect(await db.appointmentRequest.count({ where: { orgId: org.id } })).toBe(0);
    expect(await db.notification.count({ where: { orgId: org.id } })).toBe(0); // no staff pings
    expect(await db.analyticsEvent.count({ where: { orgId: org.id } })).toBe(0); // no live metrics
    expect(await db.auditEvent.count({ where: { orgId: org.id } })).toBe(0); // no action audits
    // The thread was NEVER escalated by the test turn.
    const after = await db.conversation.findUniqueOrThrow({ where: { id: conv.id } });
    expect(after.status).toBe("AI_HANDLING");
    expect(after.handlingMode).toBe("AI");
  });

  it("excludes the playground thread from the inbox list, CSV export, analytics overview and agent stats — but onboarding still counts it", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const agent = await seedDirectiveAgent(org.id);
    const { token } = await seedOwnerSession(org.id);
    streamDirectiveTurn();
    // Drain the SSE body — the engine generator only advances as the stream
    // is consumed (same contract as every other SSE test here).
    const pgRes = await postPlayground(agent.id, token, org.id, "رسالة اختبار");
    expect(pgRes.status).toBe(200);
    expect(parseSse(await pgRes.text()).at(-1)?.type).toBe("done");
    const conv = await db.conversation.findFirstOrThrow({ where: { orgId: org.id } });

    // Inbox default list: playground hidden…
    const inbox = await jsonOf(
      await callRoute(
        conversationsGET,
        buildRequest("/api/conversations"),
        { scopeHeaders: authHeaders(token, org.id, uniqueIp()) },
      ),
    );
    expect(inbox.conversations).toHaveLength(0);
    // …but an EXPLICIT channel filter still reaches it (support/debug affordance).
    const explicit = await jsonOf<{ conversations: { id: string }[] }>(
      await callRoute(
        conversationsGET,
        buildRequest("/api/conversations?channel=PLAYGROUND"),
        { scopeHeaders: authHeaders(token, org.id, uniqueIp()) },
      ),
    );
    expect(explicit.conversations.map((c) => c.id)).toEqual([conv.id]);

    // CSV export: no playground row.
    const csv = await (
      await callRoute(conversationsExportGET, buildRequest("/api/conversations/export"), {
        scopeHeaders: authHeaders(token, org.id, uniqueIp()),
      })
    ).text();
    expect(csv).not.toContain(conv.id);

    // Analytics overview: zero conversations/messages/leads everywhere.
    const overview = await jsonOf<{ totals: { conversations: number; messages: number; leads: number }; series: unknown[]; topics: { token: string }[] }>(
      await callRoute(
        analyticsOverviewGET,
        buildRequest("/api/analytics/overview?range=7d"),
        { scopeHeaders: authHeaders(token, org.id, uniqueIp()) },
      ),
    );
    expect(overview.totals.conversations).toBe(0);
    expect(overview.totals.messages).toBe(0);
    expect(overview.totals.leads).toBe(0);
    expect(overview.series.every((d) => (d as { conversations: number; messages: number; leads: number }).conversations === 0)).toBe(true);
    expect(overview.topics).toHaveLength(0); // visitor text never feeds topics

    // Agent stats: live counters stay at zero.
    const stats = await jsonOf<{ conversations30d: number; messages30d: number; leads30d: number }>(
      await callRoute(
        agentStatsGET,
        buildRequest(`/api/agents/${agent.id}/stats`),
        { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: agent.id } },
      ),
    );
    expect(stats.conversations30d).toBe(0);
    expect(stats.messages30d).toBe(0);
    expect(stats.leads30d).toBe(0);

    // Onboarding: the test turn DOES complete the "testAgent" step (kept).
    const onboarding = await jsonOf<{ steps: { key: string; done: boolean }[] }>(
      await callRoute(onboardingGET, buildRequest("/api/onboarding"), {
        scopeHeaders: authHeaders(token, org.id, uniqueIp()),
      }),
    );
    expect(onboarding.steps.find((s) => s.key === "testAgent")?.done).toBe(true);
  });

  it("still gates the sandbox on trial expiration (an expired workspace tests nothing) but NOT on exhausted billable quota", async () => {
    // (a) Trial expired → the stream opens with QUOTA_EXCEEDED and no rows.
    const expired = await seedOrg({ plan: "TRIAL", trialEndsAt: new Date(Date.now() - 86_400_000) });
    const expiredAgent = await seedDirectiveAgent(expired.id);
    const { token: expiredToken } = await seedOwnerSession(expired.id);
    streamDirectiveTurn();
    const blocked = await postPlayground(expiredAgent.id, expiredToken, expired.id, "اختبار");
    // Route-level pre-check → clean HTTP error before the stream starts.
    expect(blocked.status).toBe(403);
    expect(await db.conversation.count({ where: { orgId: expired.id } })).toBe(0);

    // (b) Quota fully consumed → the playground still works (test turns are free).
    const drained = await seedOrg({ plan: "TRIAL" });
    const drainedAgent = await seedDirectiveAgent(drained.id);
    const { token: drainedToken } = await seedOwnerSession(drained.id);
    await db.usageRecord.create({
      data: { orgId: drained.id, agentId: drainedAgent.id, operation: "CHAT", billableUnits: 100 }, // TRIAL cap = 100
    });
    streamDirectiveTurn();
    const ok = await postPlayground(drainedAgent.id, drainedToken, drained.id, "اختبار بعد استهلاك الحصة");
    expect(ok.status).toBe(200);
    const frames = parseSse(await ok.text());
    expect(frames.at(-1)?.type).toBe("done");
    // Still exactly the ONE pre-seeded usage row — the test turn added none.
    expect(await db.usageRecord.count({ where: { orgId: drained.id } })).toBe(1);
  });
});

describe("playground isolation — live channels keep the full side-effect contract (control)", () => {
  it("the SAME directives over the WIDGET route create lead + appointment + escalation + usage rows", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const agent = await seedDirectiveAgent(org.id);
    streamDirectiveTurn();

    const res = await callRoute(
      widgetMessagePOST,
      buildRequest(`/api/widget/${agent.publicId}/message`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": uniqueIp(),
          origin: "https://customer.example",
        },
        body: JSON.stringify({ visitorId: uniq("visitor"), sessionToken: newToken(), message: "اسمي سارة وجوالي 0501112223 وأريد موعدًا" }),
      }),
      { params: { publicId: agent.publicId } },
    );
    expect(res.status).toBe(200);
    const frames = parseSse(await res.text());
    const convId = frames[0].conversationId!;

    // Live behavior preserved: billing + CRM + escalation + analytics + notifications.
    expect(await db.usageRecord.count({ where: { orgId: org.id, operation: "CHAT" } })).toBe(1);
    expect(await db.lead.count({ where: { orgId: org.id } })).toBe(1);
    expect(await db.appointmentRequest.count({ where: { orgId: org.id } })).toBe(1);
    expect(await db.conversation.findUniqueOrThrow({ where: { id: convId } })).toMatchObject({ status: "ESCALATED" });
    expect(await db.notification.count({ where: { orgId: org.id } })).toBeGreaterThan(0);
    expect(await db.analyticsEvent.count({ where: { orgId: org.id } })).toBeGreaterThan(0);
  });
});
