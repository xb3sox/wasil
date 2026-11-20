import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { seedAgent, seedOrg, uniq } from "./helpers";
import { enqueueJob } from "@/lib/server/jobs/enqueue";
import { runWorkerTick } from "@/lib/server/jobs/worker";

/**
 * ISSUE-126 (D38) integration suite — the REAL handlers over the REAL chat
 * engine (chat.turn) and the REAL summary generator (conversation.summary).
 *
 * The LLM seam is mocked exactly like chat-engine-lifecycle.test.ts:
 * runAgentTurn (engine generation) and chatCompleteStream (summary
 * generation) get deterministic async shapes; everything else — quota,
 * reservation, visitor persist, directives, retrieval — runs REAL.
 *
 * Pins the at-least-once → effectively-once law for WhatsApp turns:
 *  - happy path: one tick → VISITOR + AI rows + DONE job;
 *  - full duplicate: visitor row WITH a later reply → job completes with
 *    ZERO new rows (handler pre-check);
 *  - PARTIAL FAILURE RESUME (the D38 headline): a visitor row persisted by
 *    an earlier crashed attempt, with NO reply after it → the rerun
 *    regenerates the reply WITHOUT duplicating the visitor row (engine
 *    find-or-create);
 *  - summary job: generates + persists aiSummary; a deleted conversation
 *    (retention raced the queue) is a clean no-op, not a dead letter.
 */

const ai = vi.hoisted(() => ({ runAgentTurn: vi.fn() }));
vi.mock("@/lib/server/ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/ai")>();
  return { ...actual, runAgentTurn: ai.runAgentTurn };
});
const provider = vi.hoisted(() => ({ chatCompleteStream: vi.fn() }));
vi.mock("@/lib/server/ai-provider", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/ai-provider")>();
  return { ...actual, chatCompleteStream: provider.chatCompleteStream };
});

/** Deltas + a final done event — mirrors runAgentTurn's real streaming shape. */
function streamTurn(deltas: string[], usage = { inputTokens: 50, outputTokens: 80 }) {
  ai.runAgentTurn.mockImplementationOnce(() =>
    (async function* () {
      for (const d of deltas) yield { type: "delta", text: d };
      yield { type: "done", text: deltas.join(""), usage };
    })(),
  );
}

beforeEach(async () => {
  ai.runAgentTurn.mockReset();
  provider.chatCompleteStream.mockReset();
  // Ticks assert exact result.jobs counts — clear foreign due jobs other
  // suites left behind so the counts stay deterministic.
  await db.job.deleteMany({});
});

async function seedWaThread() {
  const org = await seedOrg();
  const agent = await seedAgent(org.id);
  const contact = await db.contact.create({
    data: { orgId: org.id, phone: `+966${Math.floor(Math.random() * 1e9)}`, channel: "WHATSAPP" },
  });
  const conv = await db.conversation.create({
    data: { orgId: org.id, agentId: agent.id, channel: "WHATSAPP", status: "AI_HANDLING", handlingMode: "AI", contactId: contact.id },
  });
  return { org, agent, contact, conv };
}

async function enqueueTurn(t: { org: { id: string }; agent: { id: string }; conv: { id: string }; contact: { id: string } }, waMessageId: string, message = "مرحبا") {
  return enqueueJob({
    orgId: t.org.id,
    type: "chat.turn",
    payload: {
      orgId: t.org.id,
      agentId: t.agent.id,
      conversationId: t.conv.id,
      channel: "WHATSAPP",
      message,
      contactId: t.contact.id,
      visitorId: null,
      waMessageId,
    },
  });
}

describe("chat.turn job — real engine end to end", () => {
  it("one tick executes the turn: VISITOR + AI rows persisted, job DONE", async () => {
    const t = await seedWaThread();
    const waMessageId = uniq("wamid");
    streamTurn(["أهلاً! كيف أخدمك؟"]);
    const jobId = await enqueueTurn(t, waMessageId);

    const result = await runWorkerTick();
    expect(result.jobs).toBe(1);

    const job = await db.job.findUnique({ where: { id: jobId } });
    expect(job!.status).toBe("DONE");

    const messages = await db.message.findMany({
      where: { conversationId: t.conv.id },
      orderBy: { createdAt: "asc" },
    });
    expect(messages).toHaveLength(2);
    expect(messages[0].senderType).toBe("VISITOR");
    expect(messages[0].providerMessageId).toBe(waMessageId);
    expect(messages[1].senderType).toBe("AI");
    expect(messages[1].content).toBe("أهلاً! كيف أخدمك؟");
  });

  it("FULL duplicate (visitor row + reply already exist) → job completes, ZERO new rows", async () => {
    const t = await seedWaThread();
    const waMessageId = uniq("wamid");
    streamTurn(["جواب أول"]);
    await enqueueTurn(t, waMessageId);
    await runWorkerTick();
    expect(await db.message.count({ where: { conversationId: t.conv.id } })).toBe(2);

    // A second job for the SAME provider message (Meta redelivery outside the
    // replay window, or a queued duplicate): the handler pre-check sees the
    // answered turn and skips — no engine call, no new rows.
    streamTurn(["يجب ألا يُولَّد"]);
    const dupJob = await enqueueTurn(t, waMessageId);
    const result = await runWorkerTick();
    expect(result.jobs).toBe(1);

    const job = await db.job.findUnique({ where: { id: dupJob } });
    expect(job!.status).toBe("DONE");
    expect(await db.message.count({ where: { conversationId: t.conv.id } })).toBe(2);
    // Exactly the ONE legitimate call from turn 1 — the duplicate never
    // reached the engine (its queued mockImplementationOnce stays unused).
    expect(ai.runAgentTurn).toHaveBeenCalledTimes(1);
  });

  it("PARTIAL FAILURE RESUME: visitor persisted by a crashed attempt, no reply → rerun regenerates without duplicating", async () => {
    const t = await seedWaThread();
    const waMessageId = uniq("wamid");
    // The crash window D38 closes: attempt 1 inserted the visitor row and died
    // before generation (simulated by seeding the row directly).
    await db.message.create({
      data: {
        conversationId: t.conv.id, orgId: t.org.id, senderType: "VISITOR",
        content: "سؤال الزائر", deliveryStatus: "SENT", providerMessageId: waMessageId,
      },
    });

    streamTurn(["إجابة بعد الاستئناف"]);
    const jobId = await enqueueTurn(t, waMessageId, "سؤال الزائر");
    await runWorkerTick();

    const job = await db.job.findUnique({ where: { id: jobId } });
    expect(job!.status).toBe("DONE");

    const messages = await db.message.findMany({
      where: { conversationId: t.conv.id },
      orderBy: { createdAt: "asc" },
    });
    // Visitor NOT duplicated (find-or-create), reply generated.
    expect(messages.filter((m) => m.senderType === "VISITOR")).toHaveLength(1);
    expect(messages.filter((m) => m.senderType === "AI")).toHaveLength(1);
    expect(messages.at(-1)!.content).toBe("إجابة بعد الاستئناف");
  });
});

describe("conversation.summary job — real generator", () => {
  it("generates and persists aiSummary in one tick", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id);
    const conv = await db.conversation.create({
      data: { orgId: org.id, agentId: agent.id, channel: "WIDGET", status: "AI_HANDLING", handlingMode: "AI" },
    });
    await db.message.createMany({
      data: [
        { conversationId: conv.id, orgId: org.id, senderType: "VISITOR", content: "أريد معرفة أسعار الشحن" },
        { conversationId: conv.id, orgId: org.id, senderType: "AI", content: "الشحن داخل الرياض 25 ريالًا" },
      ],
    });
    provider.chatCompleteStream.mockResolvedValueOnce({ text: "  الزائر يسأل عن أسعار الشحن وتمت الإجابة.  ", finishReason: "stop" });

    const jobId = await enqueueJob({
      orgId: org.id,
      type: "conversation.summary",
      payload: { orgId: org.id, conversationId: conv.id },
    });
    const result = await runWorkerTick();
    expect(result.jobs).toBe(1);

    expect(await db.job.findUnique({ where: { id: jobId } })).toMatchObject({ status: "DONE" });
    const after = await db.conversation.findUnique({ where: { id: conv.id } });
    expect(after!.aiSummary).toBe("الزائر يسأل عن أسعار الشحن وتمت الإجابة.");
    expect(after!.aiSummaryAt).not.toBeNull();
  });

  it("a conversation deleted while queued (retention race) is a clean no-op, not a dead letter", async () => {
    const org = await seedOrg();
    const jobId = await enqueueJob({
      orgId: org.id,
      type: "conversation.summary",
      payload: { orgId: org.id, conversationId: uniq("gone") },
    });
    await runWorkerTick();
    const job = await db.job.findUnique({ where: { id: jobId } });
    expect(job!.status).toBe("DONE");
    expect(job!.lastError).toBeNull();
  });
});
