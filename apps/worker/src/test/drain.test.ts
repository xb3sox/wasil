import { describe, expect, it } from "vitest";

import { DEFAULT_DRAIN_TIMEOUT_MS, drainTimeoutFromEnv } from "../drain";

describe("drainTimeoutFromEnv", () => {
  it("defaults to 30 s", () => {
    expect(DEFAULT_DRAIN_TIMEOUT_MS).toBe(30_000);
    expect(drainTimeoutFromEnv({})).toBe(30_000);
  });

  it("reads WORKER_DRAIN_MS", () => {
    expect(drainTimeoutFromEnv({ WORKER_DRAIN_MS: "8000" })).toBe(8000);
    expect(drainTimeoutFromEnv({ WORKER_DRAIN_MS: " 8000 " })).toBe(8000);
  });

  it.each(["", "0", "-5", "8s", "1.5", "abc"])("ignores %j", (value) => {
    expect(drainTimeoutFromEnv({ WORKER_DRAIN_MS: value })).toBe(30_000);
  });
});
