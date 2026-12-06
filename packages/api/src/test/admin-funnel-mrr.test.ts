import { describe, expect, it } from "vitest";

import { monthlyRevenue } from "../modules/admin/funnel/mrr";

describe("monthlyRevenue", () => {
  it("normalises recurring variants to a month", () => {
    expect(monthlyRevenue({ cost: 14_900, interval: "month" })).toBe(14_900);
    expect(monthlyRevenue({ cost: 149_000, interval: "year" })).toBe(12_417);
    expect(monthlyRevenue({ cost: 520, interval: "week" })).toBe(2_253);
  });

  it("counts one-time and unknown variants as zero", () => {
    expect(monthlyRevenue({ cost: 19_900 })).toBe(0);
    expect(monthlyRevenue({ cost: 100, interval: "decade" })).toBe(0);
    expect(monthlyRevenue(undefined)).toBe(0);
  });
});
