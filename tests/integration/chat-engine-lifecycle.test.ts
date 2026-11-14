import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as widgetMessagePOST } from "@/app/api/widget/[publicId]/message/route";
import { db } from "@/lib/db";
import { estimateCost } from "@/lib/server/usage";
import { newToken } from "@/lib/server/auth";
import {
  buildRequest,
  callRoute,
  seedAgent,
  seedOrg,
  uniq,
  uniqueIp,
} from "./helpers";

/**
 * ISSUE-031 integration suite — the chat-turn lifecycle END TO END (QA-2).
 *
 * Unlike widget-message.test.ts (which mocks the whole chat-engine), this file
 * runs the REAL engine and the REAL sseStream over the REAL widget route; the
 * LLM is mocked at the exact seam the engine consumes — `runAgentTurn` inside
 * src/lib/server/chat-engine.ts imports from "./ai" — with a deterministic
 * async generator. Everything else (parseDirectives, detectLanguage,
 * ESCALATION_REASONS) stays REAL via importOriginal.
 *
 * Pins:
 *  - SSE wire contract (src/lib/server/sse.ts sseStream): frames are `data: {...}\n\n`
 *    JSON lines; a `meta` frame comes first, `delta` frames carry the reply, a
 *    `done` frame closes the turn, and the raw body terminates with the
 *    sentinel `data: [DONE]\n\n`.
 *  - Usage reservation lifecycle (chat-engine.ts:99-130, usage settle): a
 *    UsageRecord(op=CHAT, billableUnits=1) is RESERVED before generation and
 *    SETTLED after with the actual token counts + estimateCost — billable
 *    units stay at the reserved 1.
 *  - Failure path: a provider error mid-stream DELETES the reservation (failed
 *    turns never bill — the finally's settleReservation() release), the visitor
 *    message row survives (never lose customer text), no AI row is persisted,
 *    and the stream still terminates with a localized INTERNAL error frame.
 *  - Directive scrubbing (src/lib/server/directives.ts:3-75): [[LEAD]]/[[ESCALATE]]
 *    payloads are stripped from BOTH the live stream and the persisted row —
 *    the two paths must never diverge (the historical leak).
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

/**
 * Splits the raw SSE body into `data: ` payloads. JSON.stringify never emits
 * raw newlines, so "\n\n" is an unambiguous frame delimiter; the sentinel
 * frame "data: [DONE]" is returned separately.
 */
function parseSse(raw: string): { frames: Frame[]; doneSentinel: boolean } {
  expect(raw.endsWith("data: [DONE]\n\n")).toBe(true);
  const chunks = raw.split("\n\n");
  expect(chunks.at(-1)).toBe(""); // body always ends on the frame terminator
  const payloads: string[] = [];
  for (const chunk of chunks.slice(0, -1)) {
    expect(chunk.startsWith("data: ")).toBe(true);
    payloads.push(chunk.slice("data: ".length));
  }
  const last = payloads.at(-1) as string;
  const doneSentinel = last === "[DONE]";
  const frames: Frame[] = payloads
    .slice(0, -1)
    .map((p) => JSON.parse(p) as Frame);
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

describe("chat turn lifecycle — SSE wire contract over the REAL sseStream", () => {
  it("streams meta → deltas → action → done frames ending with data: [DONE], and SETTLES the CHAT reservation with actual tokens", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const agent = await seedAgent(org.id);
    streamTurn(
      [
        "أهلاً وسهلاً بك!\n",
        "[[LEAD]] زائر تجريبي | 0501234567\n",
        "سأحولك الآن لأحد زملائنا من الفريق لخدمتك بشكل أفضل\n",
        "[[ESCALATE]]",
      ],
      { inputTokens: 120, outputTokens: 340 },
    );

    const res = await postMessage(agent.publicId, "مرحبا");

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const raw = await res.text();
    const { frames, doneSentinel } = parseSse(raw);
    expect(doneSentinel).toBe(true);

    // (a) Wire contract: meta first, deltas mid-stream, done last.
    expect(frames.length).toBeGreaterThanOrEqual(4);
    expect(frames[0].type).toBe("meta");
    expect(frames[0].conversationId).toEqual(expect.any(String));
    const deltas = frames.filter((f) => f.type === "delta");
    expect(deltas.length).toBeGreaterThan(0);
    expect(frames.at(-1)?.type).toBe("done");

    // (b) Reservation SETTLED: the op=CHAT row carries the reported tokens and
    // the estimated provider cost; billableUnits stays at the reserved 1.
    const usage = await db.usageRecord.findMany({ where: { orgId: org.id } });
    expect(usage).toHaveLength(1);
    expect(usage[0].operation).toBe("CHAT");
    expect(usage[0].billableUnits).toBe(1);
    expect(usage[0].inputTokens).toBe(120);
    expect(usage[0].outputTokens).toBe(340);
    expect(usage[0].providerCost).toBe(estimateCost(120, 340));

    // Scrubbing: directive payloads never reach the visitor — stream text and
    // the persisted row are IDENTICAL and both are directive-free.
    const streamedText = deltas.map((f) => f.text ?? "").join("");
    expect(streamedText).not.toContain("[[");
    expect(streamedText).not.toContain("LEAD");
    expect(streamedText).not.toContain("ESCALATE");
    expect(streamedText).not.toContain("0501234567");
    expect(streamedText).toContain("أهلاً وسهلاً");

    const aiMsg = await db.message.findFirst({
      where: { conversationId: frames[0].conversationId, senderType: "AI" },
    });
    expect(aiMsg).not.toBeNull();
    expect(aiMsg?.content).toBe(streamedText); // persisted === streamed (scrubber contract)
    expect(aiMsg?.content).not.toContain("[[");

    // The [[ESCALATE]] directive deterministically escalated the thread.
    const actionFrame = frames.find((f) => f.type === "action");
    expect(actionFrame?.action).toBe("escalated");
    const conv = await db.conversation.findUnique({ where: { id: frames[0].conversationId } });
    expect(conv?.status).toBe("ESCALATED");

    // done frame echoes the persisted message + the exact usage.
    const done = frames.at(-1) as Frame;
    expect(done.messageId).toBe(aiMsg?.id);
    expect(done.conversationId).toBe(frames[0].conversationId);
    expect(done.usage).toEqual({ inputTokens: 120, outputTokens: 340 });
  });

  it("a mid-stream provider failure DELETES the reservation (failed turns never bill), emits a localized error frame, and still terminates", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const agent = await seedAgent(org.id);
    ai.runAgentTurn.mockImplementationOnce(() =>
      (async function* () {
        yield { type: "delta", text: "بدأت الإجابة" };
        throw new Error("provider exploded mid-stream");
      })(),
    );

    const res = await postMessage(agent.publicId, "مرحبا");
    const raw = await res.text();
    const { frames, doneSentinel } = parseSse(raw);
    expect(doneSentinel).toBe(true); // the stream ALWAYS terminates

    expect(frames[0].type).toBe("meta");
    expect(frames.some((f) => f.type === "delta")).toBe(true);
    const errFrame = frames.find((f) => f.type === "error");
    expect(errFrame?.code).toBe("INTERNAL"); // sseStream's catch-all frame
    expect(errFrame?.message).toContain("خطأ"); // localized generic — Arabic

    // The pre-generation reservation is GONE — failed turns never bill.
    expect(await db.usageRecord.count({ where: { orgId: org.id } })).toBe(0);

    // The visitor's words survive; no AI row is persisted for a failed turn.
    const msgs = await db.message.findMany({ where: { orgId: org.id } });
    expect(msgs.map((m) => m.senderType)).toEqual(["VISITOR"]);
    expect(msgs[0].content).toBe("مرحبا");
  });

  it("scrubs MID-LINE directive tokens from the persisted row too — before-token text survives, the payload line never does", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const agent = await seedAgent(org.id);
    streamTurn(
      [
        "السعر هو 100 ريال ",
        "[[LEAD]] أحمد | 0501234567 وسطر آخر مخفي\n",
        "وشكراً لتواصلك.",
      ],
      { inputTokens: 90, outputTokens: 70 },
    );

    const res = await postMessage(agent.publicId, "كم السعر");
    const { frames } = parseSse(await res.text());
    const streamedText = frames
      .filter((f) => f.type === "delta")
      .map((f) => f.text ?? "")
      .join("");

    // Text BEFORE the token stays visible; the directive line (and any text
    // after it on the same line) is swallowed to EOL — on stream AND row alike.
    expect(streamedText).toContain("السعر هو 100 ريال");
    expect(streamedText).toContain("وشكراً");
    expect(streamedText).not.toContain("[[");
    expect(streamedText).not.toContain("أحمد");
    expect(streamedText).not.toContain("0501234567");
    expect(streamedText).not.toContain("وسطر آخر");

    const aiMsg = await db.message.findFirst({
      where: { conversationId: frames[0].conversationId, senderType: "AI" },
    });
    expect(aiMsg?.content).toBe(streamedText);

    // The directive is parsed server-side but captureLead is OFF — no CRM row,
    // and the reservation is still settled normally.
    expect(await db.lead.count({ where: { orgId: org.id } })).toBe(0);
    const usage = await db.usageRecord.findFirst({ where: { orgId: org.id } });
    expect(usage?.billableUnits).toBe(1);
    expect(usage?.outputTokens).toBe(70);
  });
});

// Audit r5 (R5B-1): the suspension guard used the conversation row read BEFORE
// the turn lock. A turn queued behind an escalating turn (or a staff takeover)
// then re-evaluated the STALE pre-lock row, ran a full billed LLM reply on a
// thread the visitor was already told a human owns, and — because the widget
// always streams — the post-generation re-read still persisted the reply.
// The fix re-reads {status, handlingMode} INSIDE the lock; this pin holds the
// lock with a parked turn and proves the queued turn refuses to reply.
describe("queued turns re-read suspension state INSIDE the turn lock (audit r5)", () => {
  it("a turn queued behind an escalating turn yields HUMAN_HANDLING and never runs a billed AI reply", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const agent = await seedAgent(org.id);

    // Turn A parks inside its LLM generator while holding the turn lock; on
    // release it finishes with an [[ESCALATE]] directive.
    let releaseA!: () => void;
    const gateA = new Promise<void>((resolve) => {
      releaseA = resolve;
    });
    ai.runAgentTurn.mockImplementationOnce(() =>
      (async function* () {
        yield { type: "delta", text: "سأحوّلك لأحد زملائنا الآن" };
        await gateA;
        yield {
          type: "done",
          text: "سأحوّلك لأحد زملائنا الآن [[ESCALATE]]",
          usage: { inputTokens: 10, outputTokens: 10 },
        };
      })(),
    );

    const postOn = (sessionToken: string, conversationId: string | undefined, message: string) =>
      callRoute(
        widgetMessagePOST,
        buildRequest(`/api/widget/${agent.publicId}/message`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-real-ip": uniqueIp(),
            origin: "https://customer.example",
          },
          body: JSON.stringify({ visitorId: uniq("visitor"), sessionToken, conversationId, message }),
        }),
        { params: { publicId: agent.publicId } },
      );

    const tokenA = newToken();
    const pA = postOn(tokenA, undefined, "مرحبا");

    // Wait for turn A's thread, its pre-lock reservation, and its visitor row
    // (the visitor insert happens inside the lock, before the generator runs —
    // so a visible visitor row proves A holds the lock and is parked on gateA).
    let convId = "";
    for (let i = 0; i < 200; i++) {
      const conv = await db.conversation.findFirst({ where: { orgId: org.id } });
      if (conv) {
        convId = conv.id;
        break;
      }
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(convId).toBeTruthy();
    for (let i = 0; i < 200; i++) {
      const msgs = await db.message.count({ where: { conversationId: convId, senderType: "VISITOR" } });
      if (msgs >= 1) break;
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(await db.message.count({ where: { conversationId: convId, senderType: "VISITOR" } })).toBe(1);

    // Turn B queues on the lock while A is parked: it reads AI_HANDLING
    // pre-lock (the stale row), then blocks on acquireTurnLock. Its own
    // reservation (created pre-lock) is the queue signal.
    const pB = postOn(tokenA, convId, "رسالة ثانية");
    for (let i = 0; i < 200; i++) {
      if ((await db.usageRecord.count({ where: { orgId: org.id } })) >= 2) break;
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(await db.usageRecord.count({ where: { orgId: org.id } })).toBe(2);

    // A escalates and releases the lock; B runs the guard against the FRESH
    // in-lock read and must refuse.
    releaseA();
    const a = parseSse(await (await pA).text());
    expect(a.frames.some((f) => f.type === "action" && f.action === "escalated")).toBe(true);

    const b = parseSse(await (await pB).text());
    const errB = b.frames.find((f) => f.type === "error");
    expect(errB?.code).toBe("HUMAN_HANDLING");

    // Persist-first holds for the queued turn too (B's visitor text survives),
    // A's reply is the only AI row, the thread stays escalated, and B's
    // reservation was released (failed turns never bill).
    const msgs = await db.message.findMany({ where: { conversationId: convId }, orderBy: { createdAt: "asc" } });
    expect(msgs.filter((m) => m.senderType === "VISITOR")).toHaveLength(2);
    expect(msgs.filter((m) => m.senderType === "AI")).toHaveLength(1);
    const conv = await db.conversation.findUnique({ where: { id: convId } });
    expect(conv?.status).toBe("ESCALATED");
    expect(await db.usageRecord.count({ where: { orgId: org.id } })).toBe(1);
  });
});
