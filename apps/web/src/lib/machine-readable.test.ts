import { describe, expect, it } from "vitest";

import { PLAN_ENTITLEMENTS } from "@workspace/billing";

import { buildLlmsTxt, buildPricingManifest } from "./machine-readable";

const input = {
  baseUrl: "https://wasil.example/",
  appName: "Wasil",
  pricesPublished: false,
  apiRequestsPerMinute: 30,
};

describe("pricing.json (#591)", () => {
  const manifest = buildPricingManifest(input);

  it("lists every plan with the limits the API enforces", () => {
    expect(manifest.plans.map((plan) => plan.id)).toEqual([
      "free",
      "premium",
      "enterprise",
    ]);
    for (const plan of manifest.plans) {
      const enforced = PLAN_ENTITLEMENTS[plan.id];
      expect(plan.limits).toMatchObject({
        agents: enforced.maxAgents,
        sourcesPerAgent: enforced.maxSourcesPerAgent,
        monthlyAiReplies: enforced.maxMonthlyMessages,
      });
    }
  });

  it("publishes no prices until payments are live", () => {
    expect(manifest.pricesPublished).toBe(false);
    expect(JSON.stringify(manifest)).not.toMatch(/"(cost|price|amount)"/);
  });

  it("points at the API, the MCP server and its docs", () => {
    expect(manifest.developer).toEqual({
      openapi: "https://wasil.example/api/v1/openapi.json",
      mcp: "https://wasil.example/api/v1/mcp",
      docs: "https://wasil.example/en/docs/mcp-server",
      requestsPerMinutePerKey: 30,
    });
  });
});

describe("llms.txt (#591)", () => {
  const text = buildLlmsTxt(input);

  it("is an llms.txt: title, summary, then link sections", () => {
    expect(text.startsWith("# Wasil\n\n> ")).toBe(true);
    expect(text).toContain("## Plans and limits");
    expect(text).toContain("(https://wasil.example/pricing.json)");
    expect(text).toContain("https://wasil.example/api/v1/mcp");
  });

  it("lists each plan's limits", () => {
    expect(text).toContain("- Free: 3 agents");
    expect(text).toContain("- Premium: 10 agents");
    expect(text).toContain("100,000 AI replies a month");
    expect(text).toContain("Prices are not published yet");
  });
});
