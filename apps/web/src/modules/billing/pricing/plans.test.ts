import { describe, expect, it } from "vitest";

import { freeMonthsPerYear, getPricingPlans } from "./plans";

describe("getPricingPlans", () => {
  const plans = getPricingPlans();

  it("reads Free / Starter / Growth in SAR from the billing config", () => {
    expect(plans.map((p) => [p.id, p.monthly, p.currency])).toEqual([
      ["free", 0, "SAR"],
      ["starter", 14_900, "SAR"],
      ["growth", 44_900, "SAR"],
    ]);
    expect(plans.map((p) => p.conversations)).toEqual([50, 500, 2_000]);
  });

  it("derives the yearly price from the monthly one (2 months free)", () => {
    const starter = plans.find((p) => p.id === "starter")!;
    expect(starter.yearly).toBe(149_000);
    expect(freeMonthsPerYear(starter)).toBe(2);
    expect(freeMonthsPerYear(plans[0]!)).toBe(0);
  });
});
