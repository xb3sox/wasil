import { describe, expect, it } from "vitest";

import {
  formatCount,
  formatDay,
  formatShare,
  parsePeriod,
  summarizeSeries,
} from "./format";
import { setupComplete, setupSteps } from "./setup";

const blank = {
  agentCount: 0,
  agent: null,
  knowledge: { ready: 0, processing: 0 },
  previewed: false,
  published: false,
  widgetSeenAt: null,
};

describe("overview formatting", () => {
  it("reads only the supported periods", () => {
    expect(parsePeriod("30")).toBe(30);
    expect(parsePeriod("7")).toBe(7);
    expect(parsePeriod(["30", "7"])).toBe(30);
    expect(parsePeriod("14")).toBe(7);
    expect(parsePeriod(undefined)).toBe(7);
  });

  it("formats counts and shares per locale, with no share for an empty base", () => {
    expect(formatCount(1234, "en")).toBe("1,234");
    expect(formatCount(1234, "ar")).toBe(
      new Intl.NumberFormat("ar").format(1234),
    );
    expect(formatShare(1, 3, "en")).toBe("33%");
    expect(formatShare(1, 3, "ar")).toBe(
      new Intl.NumberFormat("ar", {
        style: "percent",
        maximumFractionDigits: 0,
      }).format(1 / 3),
    );
    expect(formatShare(0, 0, "en")).toBeNull();
  });

  it("formats UTC day keys without shifting to the local zone", () => {
    expect(formatDay("2030-06-09", "en")).toBe("Jun 9");
    expect(formatDay("2030-06-09", "en", "long")).toBe("Jun 9, 2030");
  });

  it("summarises a series: total and the first busiest day", () => {
    expect(
      summarizeSeries([
        { date: "a", conversations: 1 },
        { date: "b", conversations: 3 },
        { date: "c", conversations: 3 },
      ]),
    ).toEqual({ total: 7, busiest: { date: "b", conversations: 3 } });
    expect(summarizeSeries([{ date: "a", conversations: 0 }])).toEqual({
      total: 0,
      busiest: null,
    });
  });
});

describe("setup steps", () => {
  it("starts with nothing done", () => {
    const steps = setupSteps(blank);
    expect(steps.map((s) => [s.id, s.state])).toEqual([
      ["create", "todo"],
      ["preview", "todo"],
      ["live", "todo"],
    ]);
    expect(setupComplete(steps)).toBe(false);
  });

  it("asks for knowledge after the agent exists, and waits for a visitor after publishing", () => {
    const steps = setupSteps({
      ...blank,
      agentCount: 1,
      agent: { id: "a", name: "Bot" },
      published: true,
    });
    expect(steps.map((s) => s.state)).toEqual([
      "needs-knowledge",
      "todo",
      "waiting",
    ]);
    expect(steps.every((s) => !s.done)).toBe(true);
  });

  it("says sources are still processing instead of asking for knowledge", () => {
    const [create] = setupSteps({
      ...blank,
      agentCount: 1,
      agent: { id: "a", name: "Bot" },
      knowledge: { ready: 0, processing: 1 },
    });
    expect(create).toEqual({ id: "create", done: false, state: "processing" });
  });

  it("is complete once there is knowledge, a preview and a widget visitor", () => {
    const steps = setupSteps({
      agentCount: 1,
      agent: { id: "a", name: "Bot" },
      knowledge: { ready: 2, processing: 0 },
      previewed: true,
      published: true,
      widgetSeenAt: "2030-01-01T00:00:00.000Z",
    });
    expect(steps.every((s) => s.done)).toBe(true);
    expect(setupComplete(steps)).toBe(true);
  });
});
