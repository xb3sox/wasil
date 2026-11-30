import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { withDeadline } from "./deadline";

describe("withDeadline", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("aborts a run that is still pending at the deadline", async () => {
    const run = withDeadline(
      5000,
      (signal) =>
        new Promise<string>((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    const outcome = run.then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : "other"),
    );
    await vi.advanceTimersByTimeAsync(4999);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await outcome).toBe("aborted");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears the timer when the run finishes first", async () => {
    let seen: AbortSignal | undefined;
    const result = await withDeadline(5000, async (signal) => {
      seen = signal;
      return "ok";
    });
    expect(result).toBe("ok");
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen?.aborted).toBe(false);
  });

  it("clears the timer when the run fails", async () => {
    await expect(
      withDeadline(5000, async () => {
        throw new Error("network");
      }),
    ).rejects.toThrow("network");
    expect(vi.getTimerCount()).toBe(0);
  });
});
