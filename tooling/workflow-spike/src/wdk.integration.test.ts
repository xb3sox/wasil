import { setWorld } from "@workflow/core/runtime";
import { teardownWorkflowTests } from "@workflow/vitest";
import { createWorld } from "@workflow/world-postgres";
import { Hono } from "hono";
import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import postgres from "postgres";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { getRun } from "workflow/api";

import { failNextSends, getOutbox } from "./port";
import { dropSpikeDatabase, ensureSpikeDatabase, waitUntil } from "./test-db";
import { createWdkEngine } from "./wdk-engine";

import type { FollowUpInput, IWorkflowEngine } from "./port";

const DB = "wasil_spike_wdk";
const TWO_DAYS = 2 * 24 * 60 * 60 * 1000;
const BUNDLE = join(
  import.meta.dirname,
  "..",
  ".workflow-vitest",
  "combined.mjs",
);

type PostgresWorld = ReturnType<typeof createWorld>;
type Handler = (req: Request) => Promise<Response>;

let url = "";
let world: PostgresWorld | undefined;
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

/** "Worker boot": Postgres World, in-process handler for the compiled bundle, recovery on. */
async function bootWorker(): Promise<void> {
  const { POST } = (await import(
    /* @vite-ignore */ pathToFileURL(BUNDLE).href
  )) as {
    POST: Handler;
  };
  world = createWorld({
    connectionString: url,
    pollInterval: 50,
    applicationManagedShutdown: true,
  });
  world.registerHandler("__wkf_workflow_", POST);
  await world.start();
  setWorld(world);
}

async function stopWorker(): Promise<void> {
  setWorld(undefined);
  await world?.close?.();
  world = undefined;
}

/** Pending `sleep()` correlation ids, read from the run's event log. */
async function pendingSleeps(runId: string): Promise<string[]> {
  if (!world) return [];
  const { data } = await world.events.list({
    runId,
    pagination: { limit: 1000 },
    resolveData: "none",
  });
  const done = new Set(
    data
      .filter((e) => e.eventType === "wait_completed")
      .map((e) => e.correlationId),
  );
  return data
    .filter((e) => e.eventType === "wait_created" && !done.has(e.correlationId))
    .map((e) => e.correlationId ?? "");
}

describe("Workflow DevKit (Postgres World) behind IWorkflowEngine", () => {
  beforeAll(async () => {
    await teardownWorkflowTests(); // drop the plugin's Local World; we test the Postgres one
    await dropSpikeDatabase(DB);
    url = await ensureSpikeDatabase(DB);
    // Schema is not created by world.start(): a separate bootstrap step is required.
    const cli = createRequire(import.meta.url).resolve(
      "@workflow/world-postgres/cli",
    );
    await promisify(execFile)(process.execPath, [cli], {
      env: { ...process.env, WORKFLOW_POSTGRES_URL: url },
    });
    await bootWorker();
    engine = createWdkEngine();
  });

  beforeEach(() => {
    getOutbox().length = 0;
  });

  afterAll(async () => {
    await stopWorker();
    await dropSpikeDatabase(DB);
  });

  it("sends a follow-up after 2 days without reply (wakeUp skips the sleep)", async () => {
    const { runId } = await engine.startFollowUp(input("c-timeout"));
    await waitUntil(async () => (await pendingSleeps(runId)).length === 1);

    await getRun(runId).wakeUp();

    expect(await engine.result(runId)).toBe("followed_up");
    expect(sends("c-timeout")).toEqual(["initial", "follow_up"]);
  });

  it("stops on reply", async () => {
    const { runId } = await engine.startFollowUp(input("c-reply"));
    await waitUntil(async () => (await pendingSleeps(runId)).length === 1);

    await engine.signal("c-reply", { kind: "reply" });

    expect(await engine.result(runId)).toBe("replied");
    expect(sends("c-reply")).toEqual(["initial"]);
  });

  it("stops on opt-out", async () => {
    const { runId } = await engine.startFollowUp(input("c-optout"));
    await waitUntil(async () => (await pendingSleeps(runId)).length === 1);

    await engine.signal("c-optout", { kind: "opt_out" });

    expect(await engine.result(runId)).toBe("opted_out");
    expect(sends("c-optout")).toEqual(["initial"]);
  });

  it("survives a worker restart mid-wait without re-sending", async () => {
    const { runId } = await engine.startFollowUp(input("c-restart"));
    await waitUntil(async () => (await pendingSleeps(runId)).length === 1);

    await stopWorker();
    expect(sends("c-restart")).toEqual(["initial"]);
    await bootWorker();

    // No wakeUp(). The wait is a delayed graphile-worker job (re-checked at
    // most every ~2 h) in Postgres. Jump the JS clock past the deadline, make
    // that job due now, and the new worker must finish the run on its own.
    const realNow = Date.now.bind(Date);
    const clock = vi
      .spyOn(Date, "now")
      .mockImplementation(() => realNow() + TWO_DAYS + 30_000);
    const sql = postgres(url, { max: 1, onnotice: () => undefined });
    try {
      const due = await sql`
        UPDATE graphile_worker._private_jobs SET run_at = now()
        WHERE run_at > now() + interval '1 minute' RETURNING id`;
      expect(due.length).toBeGreaterThan(0);
      expect(await engine.result(runId)).toBe("followed_up");
    } finally {
      await sql.end();
      clock.mockRestore();
    }

    expect(await engine.result(runId)).toBe("followed_up");
    expect(sends("c-restart")).toEqual(["initial", "follow_up"]);
  });

  it("is idempotent on start and retries a failing send", async () => {
    failNextSends(2);
    const first = await engine.startFollowUp(input("c-idem"));
    const second = await engine.startFollowUp(input("c-idem"));
    expect(second.runId).toBe(first.runId);

    await waitUntil(
      async () => (await pendingSleeps(first.runId)).length === 1,
      30_000,
    );
    await engine.signal("c-idem", { kind: "reply" });

    expect(await engine.result(first.runId)).toBe("replied");
    expect(sends("c-idem")).toEqual(["initial"]);
  });

  it("throttles sends per workspace (2 per minute), not globally", async () => {
    const ids = ["t1", "t2", "t3"];
    for (const id of ids) await engine.startFollowUp(input(id, "ws-busy"));
    await engine.startFollowUp(input("t4", "ws-quiet"));

    await waitUntil(() => getOutbox().length >= 3);
    await new Promise((resolve) => setTimeout(resolve, 1_000));

    expect(getOutbox().filter((e) => e.workspaceId === "ws-busy")).toHaveLength(
      2,
    );
    expect(
      getOutbox().filter((e) => e.workspaceId === "ws-quiet"),
    ).toHaveLength(1);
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

    await waitUntil(async () => (await pendingSleeps(runId)).length === 1);
    await engine.signal("c-hono", { kind: "reply" });
    expect(await engine.result(runId)).toBe("replied");
  });
});
