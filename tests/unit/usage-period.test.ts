import { describe, expect, it } from "vitest";
import { currentPeriodStart, estimateCost } from "@/lib/server/usage";

/**
 * ISSUE-031 unit suite — billing-period math (Asia/Riyadh) + cost estimate.
 * Pins: src/lib/server/usage.ts (currentPeriodStart) and estimateCost. Pure
 * functions — no DB, no network. Quota ENFORCEMENT is pinned in
 * tests/integration/quota.test.ts against the real DB.
 *
 * ISSUE-038 FIX: period start is now MONTH-granular — 00:00 (+03:00) of the
 * 1st of the current Riyadh month. The pre-fix day-granularity deviation
 * (documented in tests/unit/usage-period.test.ts history) reset monthly caps
 * daily; pins below consciously updated to month granularity with ISSUE-038.
 */

describe("currentPeriodStart (usage.ts) — month granularity (ISSUE-038)", () => {
  it("returns midnight (00:00 +03:00) of the 1st of the current Riyadh month", () => {
    // 2025-07-15T10:00Z = 2025-07-15T13:00+03 → period starts Jul 1 00:00+03.
    expect(currentPeriodStart(new Date("2025-07-15T10:00:00Z")).toISOString()).toBe(
      "2025-06-30T21:00:00.000Z",
    );
  });

  it("rolls to the next Riyadh month exactly at 21:00Z (Riyadh midnight)", () => {
    // 2025-06-30T20:59:59Z = 23:59:59 +03 on Jun 30 → period start Jun 1 00:00+03.
    expect(currentPeriodStart(new Date("2025-06-30T20:59:59Z")).toISOString()).toBe(
      "2025-05-31T21:00:00.000Z",
    );
    // One second later = Jul 1 00:00:00 +03 → period start Jul 1 00:00+03.
    expect(currentPeriodStart(new Date("2025-06-30T21:00:00Z")).toISOString()).toBe(
      "2025-06-30T21:00:00.000Z",
    );
  });

  it("handles non-31-day months (Feb non-leap → Mar)", () => {
    // 2025-03-01T02:00Z = 05:00+03 on Mar 1 → period start Mar 1 00:00+03 = Feb 28 21:00Z.
    expect(currentPeriodStart(new Date("2025-03-01T02:00:00Z")).toISOString()).toBe(
      "2025-02-28T21:00:00.000Z",
    );
    // Late-night instant on Feb 28 (non-leap) is still inside February.
    expect(currentPeriodStart(new Date("2025-02-28T20:59:59Z")).toISOString()).toBe(
      "2025-01-31T21:00:00.000Z",
    );
  });

  it("defaults to the current instant when no argument is given", () => {
    const start = currentPeriodStart();
    expect(start.getTime()).toBeLessThanOrEqual(Date.now());
    expect(new Date(start).getUTCHours()).toBe(21); // 00:00 +03 → 21:00Z
    // The Riyadh calendar day of the period start is always the 1st.
    const riyadhDay = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Riyadh",
      day: "2-digit",
    }).format(start);
    expect(riyadhDay).toBe("01");
    // The period start is never more than 31 days behind "now" (monthly window).
    expect(Date.now() - start.getTime()).toBeLessThanOrEqual(31 * 24 * 3600 * 1000 + 1);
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
