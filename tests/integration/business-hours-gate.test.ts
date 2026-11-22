import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as widgetMessagePOST } from "@/app/api/widget/[publicId]/message/route";
import { PATCH as agentPATCH } from "@/app/api/agents/[id]/route";
import { runChatTurn } from "@/lib/server/chat-engine";
import { DEFAULT_AWAY_MESSAGE, localDayMinutes } from "@/lib/server/business-hours";
import { db } from "@/lib/db";
import { newToken } from "@/lib/server/auth";
import type { AgentDTO } from "@/lib/types";
import { authHeaders, buildRequest, callRoute, jsonOf, seedAgent, seedMembership, seedOrg, seedSessionFor, seedUser, uniq, uniqueIp } from "./helpers";

/**
 * ISSUE-127 C2 integration suite — the business-hours gate inside the REAL
 * engine over the REAL widget route (same seam as chat-engine-lifecycle.test.ts:
 * the LLM is mocked at `runAgentTurn` inside "@/lib/server/ai"; everything
 * else — parseDirectives, detectLanguage, sseStream — stays real).
 *
 * Pins:
 *  - OUTSIDE hours (enabled + now outside every window): the AI turn is
 *    REPLACED by the away flow — meta → delta(awayMessage) → done frames, a
 *    single persisted AI-role row stamped meta.away=true, the visitor's
 *    message and the conversation SURVIVE (ingest is never gated), NO model
 *    call, NO usage row (the pre-generation reservation is released), NO
 *    message_sent analytics, NO escalation.
 *  - Language awareness: an English visitor text gets the English default
 *    away message (detectLanguage drives the pick, like every engine string).
 *  - OPEN for business: within-hours windows and disabled/`"{}"` configs run
 *    the normal billed AI turn.
 *  - PLAYGROUND is NEVER gated — a testing surface must always exercise the
 *    model (documented product choice in the gate comment).
 */

const ai = vi.hoisted(() => ({ runAgentTurn: vi.fn() }));
vi.mock("@/lib/server/ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/ai")>();
  return { ...actual, runAgentTurn: ai.runAgentTurn };
});

beforeEach(() => {
  ai.runAgentTurn.mockReset();
});

/** StreamEvent payloads parsed off the wire. */
interface Frame {
  type: string;
  conversationId?: string;
  messageId?: string | null;
  text?: string;
  action?: string;
  code?: string;
  message?: string;
  usage?: { inputTokens: number; outputTokens: number };
}

function parseSse(raw: string): { frames: Frame[]; doneSentinel: boolean } {
  expect(raw.endsWith("data: [DONE]\n\n")).toBe(true);
  const chunks = raw.split("\n\n");
  expect(chunks.at(-1)).toBe("");
  const payloads: string[] = [];
  for (const chunk of chunks.slice(0, -1)) {
    expect(chunk.startsWith("data: ")).toBe(true);
    payloads.push(chunk.slice("data: ".length));
  }
  const last = payloads.at(-1) as string;
  const doneSentinel = last === "[DONE]";
  const frames: Frame[] = payloads.slice(0, -1).map((p) => JSON.parse(p) as Frame);
  return { frames, doneSentinel };
}

async function postMessage(publicId: string, message: string): Promise<Response> {
  return callRoute(
    widgetMessagePOST,
    buildRequest(`/api/widget/${publicId}/message`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-real-ip": uniqueIp(),
        origin: "https://customer.example",
      },
      body: JSON.stringify({ visitorId: uniq("visitor"), sessionToken: newToken(), message }),
    }),
    { params: { publicId } },
  );
}

/** Deltas + a final done event — mirrors runAgentTurn's real streaming shape. */
function streamTurn(deltas: string[], usage: { inputTokens: number; outputTokens: number }) {
  const full = deltas.join("");
  ai.runAgentTurn.mockImplementationOnce(() =>
    (async function* () {
      for (const d of deltas) yield { type: "delta", text: d };
      yield { type: "done", text: full, usage };
    })(),
  );
}

/* Time-stable schedule builders: the engine evaluates `new Date()` in
 * Asia/Riyadh, so windows are computed around the CURRENT Riyadh minute —
 * [now−60m, now+60m] always covers the evaluation moment (±ms skew), and
 * [now+120m, now+180m] never does. Both wrap midnight correctly (close < open
 * becomes a valid overnight window), and every day gets the same list so the
 * weekday attachment is irrelevant. */
const hhmm = (min: number) => {
  const w = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(w / 60)).padStart(2, "0")}:${String(w % 60).padStart(2, "0")}`;
};

function everyDay(windows: { open: string; close: string }[]) {
  const days: Record<string, { open: string; close: string }[]> = {};
  for (const d of ["0", "1", "2", "3", "4", "5", "6"]) days[d] = windows;
  return days;
}

function coveringNow() {
  const m = localDayMinutes(new Date(), "Asia/Riyadh").minutes;
  return everyDay([{ open: hhmm(m - 60), close: hhmm(m + 60) }]);
}

function excludingNow() {
  const m = localDayMinutes(new Date(), "Asia/Riyadh").minutes;
  return everyDay([{ open: hhmm(m + 120), close: hhmm(m + 180) }]);
}

describe("business-hours gate — OUTSIDE hours: the away flow", () => {
  it("replaces the AI turn entirely (no model call, no quota, no escalation) while ingest survives", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const agent = await seedAgent(org.id);
    const awayMessage = "وصلت رسالتك، وسنعاود التواصل معك في أوقات الدوام";
    await db.agent.update({
      where: { id: agent.id },
      data: { businessHours: JSON.stringify({ enabled: true, awayMessage, days: excludingNow() }) },
    });

    const res = await postMessage(agent.publicId, "مرحبا، أحتاج موعدًا غدًا");

    expect(res.status).toBe(200);
    const { frames, doneSentinel } = parseSse(await res.text());
    expect(doneSentinel).toBe(true);

    // Wire contract: meta first, ONE away delta, done last — no error frames.
    expect(frames[0].type).toBe("meta");
    const deltas = frames.filter((f) => f.type === "delta");
    expect(deltas).toHaveLength(1);
    expect(deltas[0].text).toBe(awayMessage);
    expect(frames.at(-1)?.type).toBe("done");
    expect(frames.some((f) => f.type === "error")).toBe(false);

    // The model was NEVER called — the gate fired before retrieval/generation.
    expect(ai.runAgentTurn).not.toHaveBeenCalled();

    // Ingest survives: conversation + visitor text + the away AI-role row.
    const convId = frames[0].conversationId as string;
    const msgs = await db.message.findMany({ where: { conversationId: convId }, orderBy: { createdAt: "asc" } });
    expect(msgs.map((m) => m.senderType)).toEqual(["VISITOR", "AI"]);
    expect(msgs[0].content).toBe("مرحبا، أحتاج موعدًا غدًا");
    expect(msgs[1].content).toBe(awayMessage);
    expect(msgs[1].deliveryStatus).toBe("SENT");
    expect(JSON.parse(msgs[1].meta ?? "{}")).toEqual({ away: true });

    // done echoes the persisted away row with zero usage.
    const done = frames.at(-1) as Frame;
    expect(done.messageId).toBe(msgs[1].id);
    expect(done.usage).toEqual({ inputTokens: 0, outputTokens: 0 });

    // NO quota consumption — the pre-generation reservation was released.
    expect(await db.usageRecord.count({ where: { orgId: org.id } })).toBe(0);

    // NO escalation, NO lead/appointment side effects, thread stays AI-handled.
    const conv = await db.conversation.findUnique({ where: { id: convId } });
    expect(conv?.status).toBe("AI_HANDLING");
    expect(conv?.handlingMode).toBe("AI");
    expect(await db.lead.count({ where: { orgId: org.id } })).toBe(0);
    expect(await db.appointmentRequest.count({ where: { orgId: org.id } })).toBe(0);

    // Funnel truth: the conversation_started ingest event fired (WIDGET),
    // but the away row is NOT a grounded AI answer — no message_sent event.
    const events = await db.analyticsEvent.findMany({ where: { orgId: org.id } });
    expect(events.some((e) => e.eventType === "conversation_started")).toBe(true);
    expect(events.filter((e) => e.eventType === "message_sent")).toHaveLength(0);
    expect(events.filter((e) => e.eventType === "escalated")).toHaveLength(0);
  });

  it("falls back to the localized DEFAULT away message, conversation-language aware", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const agent = await seedAgent(org.id);
    await db.agent.update({
      where: { id: agent.id },
      // awayMessage deliberately absent → default text path.
      data: { businessHours: JSON.stringify({ enabled: true, days: excludingNow() }) },
    });

    const res = await postMessage(agent.publicId, "hello, I need help please");
    const { frames } = parseSse(await res.text());

    // English visitor text → English default (detectLanguage drives the pick).
    const deltas = frames.filter((f) => f.type === "delta");
    expect(deltas).toHaveLength(1);
    expect(deltas[0].text).toBe(DEFAULT_AWAY_MESSAGE[1]);
    expect(ai.runAgentTurn).not.toHaveBeenCalled();
  });
});

describe("business-hours gate — OPEN for business: the normal AI turn", () => {
  it("runs the model and settles the reservation when now is inside a window", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const agent = await seedAgent(org.id);
    await db.agent.update({
      where: { id: agent.id },
      data: { businessHours: JSON.stringify({ enabled: true, days: coveringNow() }) },
    });
    streamTurn(["أهلاً وسهلاً بك!"], { inputTokens: 30, outputTokens: 50 });

    const res = await postMessage(agent.publicId, "مرحبا");
    const { frames } = parseSse(await res.text());

    expect(ai.runAgentTurn).toHaveBeenCalledTimes(1);
    const streamed = frames.filter((f) => f.type === "delta").map((f) => f.text ?? "").join("");
    expect(streamed).toContain("أهلاً وسهلاً");

    const usage = await db.usageRecord.findFirst({ where: { orgId: org.id } });
    expect(usage?.billableUnits).toBe(1);
    expect(usage?.outputTokens).toBe(50);
  });

  it("never gates a DISABLED schedule or the \"{}\" schema default", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const agentDefault = await seedAgent(org.id); // businessHours = "{}" (always-on)
    const agentDisabled = await seedAgent(org.id);
    await db.agent.update({
      where: { id: agentDisabled.id },
      // Windows that exclude now, but the gate is OFF — must still answer.
      data: { businessHours: JSON.stringify({ enabled: false, days: excludingNow() }) },
    });

    for (const a of [agentDefault, agentDisabled]) {
      streamTurn(["رد طبيعي من النموذج"], { inputTokens: 5, outputTokens: 7 });
      const res = await postMessage(a.publicId, "مرحبا");
      const { frames } = parseSse(await res.text());
      expect(frames.filter((f) => f.type === "delta").map((f) => f.text ?? "").join("")).toContain("رد طبيعي");
    }
    expect(ai.runAgentTurn).toHaveBeenCalledTimes(2);
  });

  it("does NOT gate PLAYGROUND turns — the testing surface always exercises the model", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const agent = await seedAgent(org.id);
    await db.agent.update({
      where: { id: agent.id },
      data: { businessHours: JSON.stringify({ enabled: true, days: excludingNow() }) },
    });
    streamTurn(["تجربة في الملعب"], { inputTokens: 3, outputTokens: 4 });

    const events: Frame[] = [];
    for await (const ev of runChatTurn({
      orgId: org.id,
      agentId: agent.id,
      channel: "PLAYGROUND",
      message: "مرحبا",
      stream: true,
    })) {
      events.push(ev as Frame);
    }

    expect(ai.runAgentTurn).toHaveBeenCalledTimes(1);
    expect(events.filter((f) => f.type === "delta").map((f) => f.text ?? "").join("")).toContain("تجربة في الملعب");
    const convId = events.find((f) => f.type === "meta")?.conversationId as string;
    const aiMsg = await db.message.findFirst({ where: { conversationId: convId, senderType: "AI" } });
    expect(aiMsg?.content).toContain("تجربة في الملعب");
    // Sandbox contract: playground never reserves quota, away or not.
    expect(await db.usageRecord.count({ where: { orgId: org.id } })).toBe(0);
  });
});

describe("PATCH /api/agents/[id] — businessHours validation (ISSUE-127 C2)", () => {
  async function seedManager() {
    const org = await seedOrg({ plan: "BUSINESS" });
    const user = await seedUser();
    await seedMembership(user.id, org.id, "ADMIN");
    return { org, token: await seedSessionFor(user.id) };
  }

  function patchReq(agentId: string, token: string, orgId: string, body: unknown) {
    const req = buildRequest(`/api/agents/${agentId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return callRoute(agentPATCH, req, {
      scopeHeaders: authHeaders(token, orgId, uniqueIp()),
      params: { id: agentId },
    });
  }

  it("accepts a strict-shape config, stores it and echoes the parsed DTO", async () => {
    const { org, token } = await seedManager();
    const agent = await seedAgent(org.id);
    const businessHours = {
      enabled: true,
      awayMessage: "سنعود في الصباح",
      days: { "0": [{ open: "09:00", close: "17:00" }], "6": [{ open: "22:00", close: "02:00" }] },
    };

    const res = await patchReq(agent.id, token, org.id, { businessHours });
    expect(res.status).toBe(200);
    const dto = await jsonOf<AgentDTO>(res);
    expect(dto.businessHours).toEqual(businessHours);

    // Round-trip: the stored JSON is exactly the validated payload, and the
    // engine reads THAT column — the settings tab and the gate share it.
    const row = await db.agent.findUnique({ where: { id: agent.id }, select: { businessHours: true } });
    expect(JSON.parse(row?.businessHours ?? "{}")).toEqual(businessHours);
  });

  it("rejects malformed bounds, >3 windows/day and >300-char awayMessage with 400", async () => {
    const { org, token } = await seedManager();
    const agent = await seedAgent(org.id);

    const badBodies = [
      { enabled: true, days: { "0": [{ open: "9:00", close: "17:00" }] } }, // not HH:MM
      { enabled: true, days: { "0": Array.from({ length: 4 }, () => ({ open: "09:00", close: "10:00" })) } },
      { enabled: true, awayMessage: "x".repeat(301), days: {} },
    ];
    for (const businessHours of badBodies) {
      const res = await patchReq(agent.id, token, org.id, { businessHours });
      expect(res.status).toBe(400);
    }

    // Nothing leaked through — the row keeps the always-on default.
    const row = await db.agent.findUnique({ where: { id: agent.id }, select: { businessHours: true } });
    expect(row?.businessHours).toBe("{}");
  });
});
