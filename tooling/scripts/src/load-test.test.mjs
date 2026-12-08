import assert from "node:assert/strict";
import { test } from "node:test";

import {
  evaluateGate,
  mergeReports,
  parseOptions,
  percentile,
  readChatStream,
  routeRates,
  runLoad,
} from "./load-test.mjs";

const REQUIRED = [
  "--base-url",
  "http://localhost:3000",
  "--agent-id",
  "agent_1",
  "--origin",
  "https://shop.example",
];

const sseBody = (...frames) =>
  new Response(frames.map((f) => `data: ${f}\n\n`).join("")).body;

/** A route summary that passes every gate at its target rate. */
const route = (targetRps, overrides = {}) => ({
  targetRps,
  sent: targetRps * 600,
  ok: targetRps * 600,
  okRps: targetRps,
  rateLimited: 0,
  failed: 0,
  latencyMs: { p50: 40, p95: 120, p99: 200 },
  ttftMs: null,
  ...overrides,
});
const passingReport = (overrides = {}) => ({
  model: "offline",
  durationS: 600,
  dropped: 0,
  routes: {
    chat: route(5, {
      latencyMs: { p50: 300, p95: 900, p99: 1200 },
      ttftMs: { p50: 100, p95: 300, p99: 400 },
    }),
    config: route(30),
    messages: route(10),
    health: route(5),
  },
  ...overrides,
});

await test("the default mix is the go-live recipe: 5 chat, 30 config, 10 messages, 5 health", () => {
  assert.deepEqual(routeRates(50), {
    chat: 5,
    config: 30,
    messages: 10,
    health: 5,
  });
  assert.deepEqual(routeRates(10), {
    chat: 1,
    config: 6,
    messages: 2,
    health: 1,
  });
});

await test("percentile uses nearest rank and is null without samples", () => {
  const sorted = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(percentile(sorted, 50), 50);
  assert.equal(percentile(sorted, 95), 95);
  assert.equal(percentile(sorted, 99), 99);
  assert.equal(percentile([7], 95), 7);
  assert.equal(percentile([], 95), null);
});

await test("options need the target, agent and an allowed origin", () => {
  assert.throws(() => parseOptions([]), /--base-url/);
  assert.throws(
    () => parseOptions(["--base-url", "http://localhost:3000"]),
    /--agent-id/,
  );
  const options = parseOptions(REQUIRED);
  assert.equal(options.rps, 50);
  assert.equal(options.durationS, 600);
  assert.equal(options.model, "offline");
  assert.equal(options.origin, "https://shop.example");
});

await test("a non-local target needs --confirm-host with its exact host", () => {
  const remote = [
    "--base-url",
    "https://staging.example.com",
    "--agent-id",
    "a",
    "--origin",
    "https://shop.example",
  ];
  assert.throws(() => parseOptions(remote), /--confirm-host/);
  assert.throws(
    () => parseOptions([...remote, "--confirm-host", "prod.example.com"]),
    /--confirm-host/,
  );
  assert.equal(
    parseOptions([...remote, "--confirm-host", "staging.example.com"]).baseUrl,
    "https://staging.example.com",
  );
});

await test("bad numbers and unknown model modes are refused", () => {
  assert.throws(() => parseOptions([...REQUIRED, "--rps", "0"]), /--rps/);
  assert.throws(
    () => parseOptions([...REQUIRED, "--duration", "abc"]),
    /--duration/,
  );
  assert.throws(() => parseOptions([...REQUIRED, "--model", "gpt"]), /--model/);
});

await test("the chat probe times the first non-empty text delta", async () => {
  let clock = 0;
  const now = () => (clock += 10);
  const result = await readChatStream(
    sseBody(
      JSON.stringify({ type: "start" }),
      JSON.stringify({ type: "text-start", id: "t" }),
      JSON.stringify({ type: "text-delta", id: "t", delta: "" }),
      JSON.stringify({ type: "text-delta", id: "t", delta: "Hi" }),
      JSON.stringify({ type: "finish" }),
      "[DONE]",
    ),
    0,
    now,
  );
  assert.equal(result.ttftMs, 10);
  assert.equal(result.streamError, null);
});

await test("the chat probe joins frames split across chunks", async () => {
  const frame = `data: ${JSON.stringify({ type: "text-delta", delta: "مرحبا" })}\n\ndata: [DONE]\n\n`;
  const bytes = new TextEncoder().encode(frame);
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, 7));
      controller.enqueue(bytes.slice(7, 30));
      controller.enqueue(bytes.slice(30));
      controller.close();
    },
  });
  const result = await readChatStream(body, 0, () => 5);
  assert.equal(result.ttftMs, 5);
  assert.equal(result.streamError, null);
});

await test("an error frame or a stream without its end marker is a failure", async () => {
  const errored = await readChatStream(
    sseBody(JSON.stringify({ type: "error", errorText: "boom" }), "[DONE]"),
    0,
    () => 1,
  );
  assert.equal(errored.streamError, "boom");
  const cut = await readChatStream(
    sseBody(JSON.stringify({ type: "text-delta", delta: "x" })),
    0,
    () => 1,
  );
  assert.match(cut.streamError, /ended/);
});

await test("a full offline run at target passes the gate", () => {
  const gate = evaluateGate(passingReport());
  assert.deepEqual(gate.failures, []);
  assert.equal(gate.pass, true);
});

await test("429s at or above 1% fail the gate", () => {
  const report = passingReport();
  report.routes.config = route(30, { rateLimited: 180 });
  assert.match(evaluateGate(report).failures.join("\n"), /429/);
});

await test("server errors at or above 0.1% fail the gate", () => {
  const report = passingReport();
  report.routes.messages = route(10, { failed: 6 });
  assert.match(evaluateGate(report).failures.join("\n"), /5xx/);
});

await test("a route below 98% of its target 2xx RPS fails the gate", () => {
  const report = passingReport();
  report.routes.config = route(30, { okRps: 29 });
  assert.match(evaluateGate(report).failures.join("\n"), /config/);
});

await test("non-chat p95 at or above 500 ms fails the gate", () => {
  const report = passingReport();
  report.routes.health = route(5, {
    latencyMs: { p50: 1, p95: 500, p99: 900 },
  });
  assert.match(evaluateGate(report).failures.join("\n"), /health p95/);
});

await test("chat latency is gated on the real model only", () => {
  const slowChat = route(5, {
    latencyMs: { p50: 2000, p95: 4000, p99: 5000 },
    ttftMs: { p50: 600, p95: 900, p99: 1000 },
  });
  const offline = passingReport();
  offline.routes.chat = slowChat;
  assert.equal(evaluateGate(offline).pass, true);

  const real = passingReport({ model: "real", durationS: 120 });
  real.routes.chat = slowChat;
  const failures = evaluateGate(real).failures.join("\n");
  assert.match(failures, /first text p95/);
  assert.match(failures, /complete turn p95/);
});

await test("chat turns answered without the model fail the gate", () => {
  const report = passingReport();
  report.routes.chat = route(5, { degraded: { quota: 3 } });
  assert.match(evaluateGate(report).failures.join("\n"), /without the model/);
});

await test("a run where most turns are refusals is not evidence of the answer path", () => {
  const report = passingReport();
  report.routes.chat = route(5, { refusals: 1600 });
  assert.match(evaluateGate(report).failures.join("\n"), /refusals/);
  report.routes.chat = route(5, { refusals: 100 });
  assert.equal(evaluateGate(report).pass, true);
});

await test("a quota-exceeded or refused turn is told apart from a real answer", async () => {
  let chats = 0;
  const fetchImpl = async (url) => {
    if (!new URL(url).pathname.endsWith("/chat/stream")) {
      return new Response("{}", { status: 200 });
    }
    chats += 1;
    return new Response(
      `data: ${JSON.stringify({ type: "text-delta", delta: "notice" })}\n\ndata: [DONE]\n\n`,
      {
        headers: {
          "content-type": "text/event-stream",
          "x-conversation-id": `c${chats}`,
          "x-visitor-token": "t",
          ...(chats === 1
            ? { "x-quota-exceeded": "true" }
            : { "x-refusal": "true" }),
        },
      },
    );
  };
  const options = parseOptions([...REQUIRED, "--rps", "20", "--duration", "1"]);
  const report = await runLoad(options, { fetchImpl, tickMs: 5 });
  assert.equal(report.routes.chat.sent, 2);
  assert.equal(report.routes.chat.ok, 1);
  assert.deepEqual(report.routes.chat.degraded, { quota: 1 });
  assert.equal(report.routes.chat.refusals, 1);
});

await test("a short offline run or a saturated generator is not gate evidence", () => {
  assert.match(
    evaluateGate(passingReport({ durationS: 30 })).failures.join("\n"),
    /600 s/,
  );
  assert.match(
    evaluateGate(passingReport({ dropped: 3 })).failures.join("\n"),
    /dropped/,
  );
});

await test("a run sends the mix, threads the visitor session and summarises it", async () => {
  /** @type {{ url: string, init: RequestInit }[]} */
  const calls = [];
  let conv = 0;
  let configCalls = 0;
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const path = new URL(url).pathname;
    if (path.endsWith("/chat/stream")) {
      const body = JSON.parse(String(init.body));
      const id = body.conversationId ?? `c${++conv}`;
      return new Response(
        `data: ${JSON.stringify({ type: "text-delta", delta: "ok" })}\n\ndata: [DONE]\n\n`,
        {
          headers: {
            "content-type": "text/event-stream",
            "x-conversation-id": id,
            "x-visitor-token": `tok-${id}`,
          },
        },
      );
    }
    if (path.endsWith("/config")) {
      configCalls += 1;
      return new Response("{}", { status: configCalls % 2 ? 200 : 429 });
    }
    return new Response("{}", { status: 200 });
  };
  const options = parseOptions([
    ...REQUIRED,
    "--rps",
    "20",
    "--duration",
    "1",
    "--turns",
    "2",
    "--turn-gap",
    "0",
  ]);
  const report = await runLoad(options, { fetchImpl, tickMs: 5 });

  const sent = (suffix) =>
    calls.filter((c) => new URL(c.url).pathname.endsWith(suffix));
  assert.equal(sent("/chat/stream").length, 2);
  assert.equal(sent("/config").length, 12);
  assert.equal(sent("/api/health").length, 2);
  assert.equal(
    sent("/messages").length + report.skipped,
    4,
    "message reads are sent, or skipped before any conversation exists",
  );

  for (const call of calls) {
    if (new URL(call.url).pathname.startsWith("/api/widget/")) {
      assert.equal(call.init.headers.origin, "https://shop.example");
    }
  }
  const [first, second] = sent("/chat/stream").map((c) =>
    JSON.parse(/** @type {string} */ (c.init.body)),
  );
  assert.equal(first.conversationId, undefined);
  assert.equal(
    second.conversationId,
    "c1",
    "a later turn reuses the conversation",
  );
  assert.equal(
    sent("/chat/stream")[1].init.headers["x-visitor-token"],
    "tok-c1",
  );
  for (const call of sent("/messages")) {
    assert.match(call.url, /\/conversations\/c1\/messages$/);
    assert.equal(call.init.headers["x-visitor-token"], "tok-c1");
  }

  assert.equal(report.routes.chat.ok, 2);
  assert.equal(report.routes.config.rateLimited, 6);
  assert.equal(report.routes.chat.ttftMs.p95 >= 0, true);
  assert.equal(report.gate.pass, false, "a 1 s run is never gate evidence");
});

await test("reports from several runners merge into one gate result", () => {
  const runner = (ok) => ({
    ...passingReport(),
    routes: {
      chat: { ...route(2.5), sent: 1500, ok: 1500 },
      config: { ...route(15), sent: 9000, ok },
      messages: { ...route(5), sent: 3000, ok: 3000 },
      health: { ...route(2.5), sent: 1500, ok: 1500 },
    },
    samples: {
      chat: { ok: [100, 200], ttft: [50] },
      config: { ok: [10, 20, 30], ttft: [] },
      messages: { ok: [5], ttft: [] },
      health: { ok: [1], ttft: [] },
    },
  });
  const merged = mergeReports([runner(9000), runner(8000)]);
  assert.equal(merged.routes.config.targetRps, 30);
  assert.equal(merged.routes.config.sent, 18000);
  assert.equal(merged.routes.config.ok, 17000);
  assert.equal(merged.routes.config.latencyMs.p50, 20);
  assert.equal(merged.routes.chat.ttftMs.p95, 50);
  assert.match(merged.gate.failures.join("\n"), /config/);
});
