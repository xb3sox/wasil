import { describe, expect, it } from "vitest";
import { currentPeriodStart, estimateCost } from "@/lib/server/usage";

/**
 * ISSUE-031 unit suite — billing-period math (Asia/Riyadh) + cost estimate.
 * Pins: src/lib/server/usage.ts:10-18 (currentPeriodStart) and :143-145
 * (estimateCost). Pure functions — no DB, no network. Quota ENFORCEMENT is
 * pinned in tests/integration/quota.test.ts against the real DB.
 *
 * ⚠️ DISCOVERED DEVIATION (new follow-up ISSUE-038, deliberately NOT fixed
 * here per ISSUE-031 constraints): the docstring says "Start of the current
 * BILLING MONTH", but the en-CA format includes the DAY component, so the
 * function actually returns the start of the current Riyadh DAY (00:00+03).
 * Quota windows therefore reset DAILY, not monthly. These tests pin the
 * behavior AS IMPLEMENTED — if the function is fixed to month granularity,
 * these expectations must be consciously updated together with ISSUE-038.
 */

describe("currentPeriodStart (usage.ts:10) — pinned AS IMPLEMENTED (daily granularity)", () => {
  it("returns midnight (00:00 +03:00) of the current Riyadh day", () => {
    // 2025-07-15T10:00Z = 2025-07-15T13:00+03 → period starts Jul 15 00:00+03.
    expect(currentPeriodStart(new Date("2025-07-15T10:00:00Z")).toISOString()).toBe(
      "2025-07-14T21:00:00.000Z",
    );
  });

  it("rolls to the next Riyadh day exactly at 21:00Z (Riyadh midnight)", () => {
    // 2025-06-30T20:59:59Z = 23:59:59 +03 on Jun 30 → period start Jun 30 00:00+03.
    expect(currentPeriodStart(new Date("2025-06-30T20:59:59Z")).toISOString()).toBe(
      "2025-06-29T21:00:00.000Z",
    );
    // One second later = Jul 1 00:00:00 +03 → period start Jul 1 00:00+03.
    expect(currentPeriodStart(new Date("2025-06-30T21:00:00Z")).toISOString()).toBe(
      "2025-06-30T21:00:00.000Z",
    );
  });

  it("stays stable across the whole Riyadh day (short months included)", () => {
    // Early-morning instant same day as the boundary test above.
    expect(currentPeriodStart(new Date("2025-02-28T02:00:00Z")).toISOString()).toBe(
      "2025-02-27T21:00:00.000Z",
    );
    expect(currentPeriodStart(new Date("2025-02-28T20:59:59Z")).toISOString()).toBe(
      "2025-02-27T21:00:00.000Z",
    );
  });

  it("defaults to the current instant when no argument is given", () => {
    const start = currentPeriodStart();
    expect(start.getTime()).toBeLessThanOrEqual(Date.now());
    expect(new Date(start).getUTCHours()).toBe(21); // 00:00 +03 → 21:00Z
    // The period start is never more than 24h behind "now" (daily window).
    expect(Date.now() - start.getTime()).toBeLessThanOrEqual(24 * 3600 * 1000 + 1);
  });
});

describe("estimateCost (usage.ts:143)", () => {
  it("prices 1M input tokens at $0.06", () => {
    expect(estimateCost(1_000_000, 0)).toBe(0.06);
  });

  it("prices 1M output tokens at $0.24", () => {
    expect(estimateCost(0, 1_000_000)).toBe(0.24);
  });

  it("combines input + output and rounds to 6 decimals", () => {
    expect(estimateCost(500_000, 500_000)).toBeCloseTo(0.15, 6);
    expect(estimateCost(1, 1)).toBe(0); // rounds away to 6dp
  });
});
