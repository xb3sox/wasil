/**
 * Issue #38: every exit path of a chat generation is metered and settles
 * `getMetrics()` - finished, aborted (visitor disconnect / takeover),
 * errored (error part or a provider stream that throws) and a cancelled
 * response body. No real provider: a mock model streams slowly.
 */
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { and, eq } from "@workspace/db";
import { agent, aiCostEvent, organization } from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import {
  createVercelModelGateway,
  REWRITE_TIMEOUT_MS,
  rewriteMultiTurnQuery,
} from "../modules/chat/model-gateway";
import { executeGroundedChatTurn } from "../modules/chat/service";

import type { StreamGenerationInput } from "../modules/core/contracts";

type OnFinish = NonNullable<StreamGenerationInput["onFinish"]>;
type OnIncomplete = NonNullable<StreamGenerationInput["onIncomplete"]>;
type OnUsage = NonNullable<
  Parameters<typeof rewriteMultiTurnQuery>[0]["onUsage"]
>;

const spy = vi.hoisted(() => ({
  /** `createDefaultModelGateway` / the query rewrite use the mock model. */
  live: false,
  /**
   * The query-rewrite model, when set: "hang" never answers (until
   * aborted). null: the slow streaming chat model.
   */
  rewrite: null as "hang" | "answer" | null,
  /** Abort signal the mock model saw on its last call. */
  lastSignal: undefined as AbortSignal | undefined,
}));

const USAGE = {
  inputTokens: {
    total: 10,
    noCache: 10,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};

/**
 * Streams "w0 w1 ... w5" one delta every 20ms, honouring the abort signal.
 * `fail`: "throw" errors the provider stream at delta 2; "part" sends an
 * error part there and ends the stream.
 */
function slowModel(fail?: "throw" | "part") {
  return new MockLanguageModelV4({
    doStream: async ({ abortSignal }) => {
      spy.lastSignal = abortSignal;
      let i = 0;
      return {
        stream: new ReadableStream({
          async pull(controller) {
            await new Promise((r) => setTimeout(r, 20));
            if (abortSignal?.aborted) {
              controller.error(abortSignal.reason);
              return;
            }
            if (i === 0) controller.enqueue({ type: "text-start", id: "t" });
            if (fail && i === 2) {
              if (fail === "throw") {
                controller.error(new Error("provider stream broke"));
              } else {
                controller.enqueue({ type: "error", error: new Error("bad") });
                controller.close();
              }
              return;
            }
            if (i < 6) {
              controller.enqueue({
                type: "text-delta",
                id: "t",
                delta: `w${i} `,
              });
              i++;
              return;
            }
            controller.enqueue({ type: "text-end", id: "t" });
            controller.enqueue({
              type: "finish",
              finishReason: { unified: "stop", raw: undefined },
              usage: USAGE,
            });
            controller.close();
          },
        }),
      };
    },
  });
}

const rewriteModel = () =>
  new MockLanguageModelV4({
    doGenerate: async ({ abortSignal }) => {
      if (spy.rewrite === "answer") {
        return {
          content: [{ type: "text", text: "standalone query" }],
          finishReason: { unified: "stop", raw: undefined },
          usage: USAGE,
          warnings: [],
        };
      }
      return new Promise((_, reject) => {
        abortSignal?.addEventListener("abort", () =>
          reject(abortSignal.reason as Error),
        );
      });
    },
  });

vi.mock("../modules/ai/provider", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../modules/ai/provider")>();
  return {
    ...actual,
    isChatLive: () => spy.live,
    resolveLanguageModel: () =>
      spy.rewrite === null ? slowModel() : rewriteModel(),
  };
});

vi.mock("../modules/retrieval/retrieval-service", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../modules/retrieval/retrieval-service")
    >();
  return {
    ...actual,
    retrieveWorkspaceChunks: async () => ({
      chunks: [
        {
          chunkId: "chunk-metering",
          score: 0.99,
          denseScore: 0.99,
          content: "We are open from 9am to 5pm, Sunday to Thursday.",
          sourceId: "src-metering",
        },
      ],
      maxDenseScore: 0.99,
      retrievalMs: 1,
    }),
  };
});

const baseInput = (
  extra: Partial<StreamGenerationInput>,
): StreamGenerationInput => ({
  workspaceId: "org_metering_unit",
  agentId: "agt_metering_unit",
  model: "gpt-4o-mini",
  temperature: 0.2,
  maxTokens: 100,
  systemInstructions: "S".repeat(400),
  messages: [{ role: "user", content: "hello there" }],
  ...extra,
});

/** Reads the response body; aborts / cancels after `stopAfter` chunks. */
async function drain(
  res: Response,
  stopAfter?: { chunks: number; action: () => void | Promise<void> },
): Promise<void> {
  const reader = res.body!.getReader();
  let n = 0;
  try {
    for (;;) {
      const { done } = await reader.read();
      if (done) return;
      n++;
      if (stopAfter && n === stopAfter.chunks) await stopAfter.action();
    }
  } catch {
    // Aborted / errored streams end the read with an error.
  }
}

function withTimeout<T>(promise: Promise<T>, ms = 3000): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error("did not settle")), ms),
    ),
  ]);
}

describe("live gateway settles and meters every exit path", () => {
  beforeEach(() => {
    spy.lastSignal = undefined;
  });

  it("finished: onFinish gets the provider's usage", async () => {
    const onFinish = vi.fn<OnFinish>(async () => {});
    const onIncomplete = vi.fn<OnIncomplete>(async () => {});
    const out = await createVercelModelGateway(() => slowModel()).streamText(
      baseInput({ onFinish, onIncomplete }),
    );
    await drain(out.toUIMessageStreamResponse());
    const metrics = await withTimeout(out.getMetrics());
    expect(metrics).toMatchObject({ promptTokens: 10, completionTokens: 5 });
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onIncomplete).not.toHaveBeenCalled();
  });

  it("aborted mid-stream: estimated usage with status aborted", async () => {
    const ac = new AbortController();
    const onFinish = vi.fn<OnFinish>(async () => {});
    const onIncomplete = vi.fn<OnIncomplete>(async () => {});
    const out = await createVercelModelGateway(() => slowModel()).streamText(
      baseInput({ abortSignal: ac.signal, onFinish, onIncomplete }),
    );
    await drain(out.toUIMessageStreamResponse(), {
      chunks: 4,
      action: () => ac.abort(),
    });
    const metrics = await withTimeout(out.getMetrics());
    expect(onFinish).not.toHaveBeenCalled();
    expect(onIncomplete).toHaveBeenCalledTimes(1);
    expect(onIncomplete).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "aborted",
        // 400 system chars + "\n" + 11 message chars, ~4 chars a token.
        promptTokens: 103,
      }),
    );
    expect(metrics.promptTokens).toBe(103);
    expect(metrics.completionTokens).toBeGreaterThan(0);
    expect(metrics.estimatedCostUsd).toBeGreaterThan(0);
  });

  it("cancelled response body: the generation is aborted and metered", async () => {
    const onIncomplete = vi.fn<OnIncomplete>(async () => {});
    const out = await createVercelModelGateway(() => slowModel()).streamText(
      baseInput({ onIncomplete }),
    );
    const res = out.toUIMessageStreamResponse();
    const reader = res.body!.getReader();
    await reader.read();
    await reader.read();
    await reader.cancel();
    await withTimeout(out.getMetrics());
    expect(onIncomplete).toHaveBeenCalledWith(
      expect.objectContaining({ status: "aborted" }),
    );
    expect(spy.lastSignal?.aborted).toBe(true);
  });

  it.each(["throw", "part"] as const)(
    "provider failure (%s): status errored, getMetrics resolves",
    async (fail) => {
      const onFinish = vi.fn<OnFinish>(async () => {});
      const onIncomplete = vi.fn<OnIncomplete>(async () => {});
      const out = await createVercelModelGateway(() =>
        slowModel(fail),
      ).streamText(baseInput({ onFinish, onIncomplete }));
      await drain(out.toUIMessageStreamResponse());
      await withTimeout(out.getMetrics());
      expect(onFinish).not.toHaveBeenCalled();
      expect(onIncomplete).toHaveBeenCalledTimes(1);
      expect(onIncomplete).toHaveBeenCalledWith(
        expect.objectContaining({ status: "errored" }),
      );
    },
  );

  it("a failing onFinish still settles getMetrics", async () => {
    const out = await createVercelModelGateway(() => slowModel()).streamText(
      baseInput({
        onFinish: async () => {
          throw new Error("storage failed");
        },
      }),
    );
    await drain(out.toUIMessageStreamResponse());
    await expect(withTimeout(out.getMetrics())).resolves.toMatchObject({
      promptTokens: 10,
    });
  });
});

describe("query rewrite", () => {
  it("waits at least 2s and records estimated usage when it times out", async () => {
    expect(REWRITE_TIMEOUT_MS).toBeGreaterThanOrEqual(2000);
    spy.live = true;
    spy.rewrite = "hang";
    try {
      const onUsage = vi.fn<OnUsage>(async () => {});
      const started = Date.now();
      const query = await rewriteMultiTurnQuery({
        history: [{ role: "user", content: "Do you open on Fridays?" }],
        latestQuery: "and Saturdays?",
        onUsage,
      });
      expect(Date.now() - started).toBeGreaterThanOrEqual(1900);
      expect(query).toBe("and Saturdays?");
      expect(onUsage).toHaveBeenCalledWith(
        expect.objectContaining({ status: "aborted", completionTokens: 0 }),
      );
    } finally {
      spy.live = false;
      spy.rewrite = null;
    }
  }, 10_000);

  it("records the provider's usage when it answers", async () => {
    spy.live = true;
    spy.rewrite = "answer";
    try {
      const onUsage = vi.fn<OnUsage>(async () => {});
      const query = await rewriteMultiTurnQuery({
        history: [{ role: "user", content: "Do you open on Fridays?" }],
        latestQuery: "and Saturdays?",
        onUsage,
      });
      expect(query).toBe("standalone query");
      expect(onUsage).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "completed",
          promptTokens: 10,
          completionTokens: 5,
        }),
      );
    } finally {
      spy.live = false;
      spy.rewrite = null;
    }
  });
});

describe("chat turn aborted mid-stream", () => {
  const run = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const orgId = `org_meter_${run}`;
  const agentId = `agt_meter_${run}`;

  afterAll(async () => {
    spy.live = false;
    await db.delete(organization).where(eq(organization.id, orgId));
  });

  it("writes an ai_cost_event with status aborted", async () => {
    await db.insert(organization).values({
      id: orgId,
      name: `Metering ${run}`,
      slug: `meter-${run}`,
      createdAt: new Date(),
    });
    await db.insert(agent).values({
      id: agentId,
      workspaceId: orgId,
      name: "Metering",
      slug: `metering-${run}`,
      status: "active",
    });
    const [foundAgent] = await db
      .select()
      .from(agent)
      .where(eq(agent.id, agentId));
    if (!foundAgent) throw new Error("agent not seeded");

    spy.live = true;
    const ac = new AbortController();
    const res = await executeGroundedChatTurn({
      foundAgent,
      workspaceId: orgId,
      visitorId: "vis_meter",
      channel: "playground",
      messages: [{ role: "user", content: "When are you open?" }],
      abortSignal: ac.signal,
    });
    await drain(res, { chunks: 3, action: () => ac.abort() });

    let rows: Array<typeof aiCostEvent.$inferSelect> = [];
    for (let i = 0; i < 50 && rows.length === 0; i++) {
      rows = await db
        .select()
        .from(aiCostEvent)
        .where(
          and(
            eq(aiCostEvent.workspaceId, orgId),
            eq(aiCostEvent.agentId, agentId),
          ),
        );
      if (rows.length === 0) await new Promise((r) => setTimeout(r, 50));
    }
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "aborted" });
    expect(rows[0]!.promptTokens).toBeGreaterThan(0);
    expect(Number(rows[0]!.estimatedCostUsd)).toBeGreaterThan(0);
  }, 30_000);
});
