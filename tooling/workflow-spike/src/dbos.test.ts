import { Hono } from "hono";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  isDbosRunWaiting,
  launchDbosEngine,
  shutdownDbosEngine,
} from "./dbos-engine";
import { failNextSends, getOutbox } from "./port";
import { dropSpikeDatabase, ensureSpikeDatabase, waitUntil } from "./test-db";

import type { FollowUpInput, IWorkflowEngine } from "./port";

const DB = "wasil_spike_dbos";
const TWO_DAYS = 2 * 24 * 60 * 60 * 1000;

/** Fake clock: shifts `Date.now()` by an offset; timers stay real. */
let clockOffset = 0;
const realNow = Date.now.bind(Date);

let url = "";
let engine: IWorkflowEngine;

const input = (
  conversationId: string,
  workspaceId = `ws-${conversationId}`,
): FollowUpInput => ({
  workspaceId,
  conversationId,
  text: "Hi, your order is ready",
  followUpText: "Just checking in",
  waitMs: TWO_DAYS,
});

const sends = (conversationId: string) =>
  getOutbox()
    .filter((e) => e.conversationId === conversationId)
    .map((e) => e.kind);

const launch = () =>
  launchDbosEngine({
    systemDatabaseUrl: url,
    sendsPerPeriod: 2,
    periodSec: 60,
  });

describe("DBOS Transact behind IWorkflowEngine", () => {
  beforeAll(async () => {
    await dropSpikeDatabase(DB);
    url = await ensureSpikeDatabase(DB);
  });

  beforeEach(async () => {
    clockOffset = 0;
    vi.spyOn(Date, "now").mockImplementation(() => realNow() + clockOffset);
    getOutbox().length = 0;
    engine = await launch();
  });

  afterEach(async () => {
    await shutdownDbosEngine();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await dropSpikeDatabase(DB);
  });

  it("sends a follow-up after 2 days without reply (fake clock)", async () => {
    const { runId } = await engine.startFollowUp(input("c-timeout"));
    await waitUntil(() => isDbosRunWaiting(runId));

    clockOffset = TWO_DAYS + 1_000;

    expect(await engine.result(runId)).toBe("followed_up");
    expect(sends("c-timeout")).toEqual(["initial", "follow_up"]);
  });

  it("stops on reply", async () => {
    const { runId } = await engine.startFollowUp(input("c-reply"));
    await waitUntil(() => sends("c-reply").length === 1);

    await engine.signal("c-reply", { kind: "reply" });

    expect(await engine.result(runId)).toBe("replied");
    expect(sends("c-reply")).toEqual(["initial"]);
  });

  it("stops on opt-out", async () => {
    const { runId } = await engine.startFollowUp(input("c-optout"));
    await waitUntil(() => sends("c-optout").length === 1);

    await engine.signal("c-optout", { kind: "opt_out" });

    expect(await engine.result(runId)).toBe("opted_out");
    expect(sends("c-optout")).toEqual(["initial"]);
  });

  it("survives a worker restart mid-wait without re-sending", async () => {
    const { runId } = await engine.startFollowUp(input("c-restart"));
    await waitUntil(() => isDbosRunWaiting(runId));

    await shutdownDbosEngine();
    engine = await launch(); // recovers pending workflows of this executor
    clockOffset = TWO_DAYS + 1_000;

    expect(await engine.result(runId)).toBe("followed_up");
    expect(sends("c-restart")).toEqual(["initial", "follow_up"]);
  });

  it("is idempotent on start and retries a failing send", async () => {
    failNextSends(2);
    const first = await engine.startFollowUp(input("c-idem"));
    const second = await engine.startFollowUp(input("c-idem"));
    expect(second.runId).toBe(first.runId);

    await waitUntil(() => sends("c-idem").length === 1);
    await engine.signal("c-idem", { kind: "reply" });

    expect(await engine.result(first.runId)).toBe("replied");
    expect(sends("c-idem")).toEqual(["initial"]);
  });

  it("throttles sends per workspace (2 per 60 s), not globally", async () => {
    for (const id of ["t1", "t2", "t3"])
      await engine.startFollowUp(input(id, "ws-busy"));
    await engine.startFollowUp(input("t4", "ws-quiet"));

    await waitUntil(() => getOutbox().length >= 3);
    await new Promise((resolve) => setTimeout(resolve, 500));

    const busy = getOutbox().filter((e) => e.workspaceId === "ws-busy");
    const quiet = getOutbox().filter((e) => e.workspaceId === "ws-quiet");
    expect(busy).toHaveLength(2);
    expect(quiet).toHaveLength(1);

    for (const id of ["t1", "t2", "t3", "t4"])
      await engine.signal(id, { kind: "opt_out" });
  });

  it("starts from a Hono route in the same process", async () => {
    const app = new Hono();
    app.post("/follow-ups/:id", async (c) => {
      const { runId } = await engine.startFollowUp(input(c.req.param("id")));
      return c.json({ runId }, 202);
    });

    const res = await app.request("/follow-ups/c-hono", { method: "POST" });
    expect(res.status).toBe(202);
    const { runId } = (await res.json()) as { runId: string };

    await waitUntil(() => sends("c-hono").length === 1);
    await engine.signal("c-hono", { kind: "reply" });
    expect(await engine.result(runId)).toBe("replied");
  });
});
