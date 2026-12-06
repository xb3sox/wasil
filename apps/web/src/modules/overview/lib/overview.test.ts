import { describe, expect, it } from "vitest";

import {
  ANALYTICS_PERIODS,
  computeDelta,
  formatCostPerReply,
  formatCount,
  formatDay,
  formatShare,
  parsePeriod,
  summarizeSeries,
} from "./format";
import { setupComplete, setupSteps } from "./setup";

import type { SetupData } from "./setup";

const blank: SetupData = {
  agentCount: 0,
  agent: null,
  knowledge: { ready: 0, processing: 0 },
  previewed: false,
  published: false,
  widgetSeenAt: null,
  whatsappConnected: false,
};

describe("overview formatting", () => {
  it("reads only the supported periods", () => {
    expect(parsePeriod("30")).toBe(30);
    expect(parsePeriod("7")).toBe(7);
    expect(parsePeriod(["30", "7"])).toBe(30);
    expect(parsePeriod("14")).toBe(7);
    expect(parsePeriod(undefined)).toBe(7);
    // The Home stops at 30 days; Analytics also offers 90.
    expect(parsePeriod("90")).toBe(7);
    expect(parsePeriod("90", ANALYTICS_PERIODS)).toBe(90);
  });

  it("compares with the previous period as a signed whole percent", () => {
    expect(computeDelta(15, 10, "en")).toEqual({
      kind: "change",
      direction: "up",
      percent: "+50%",
    });
    expect(computeDelta(5, 10, "en")).toEqual({
      kind: "change",
      direction: "down",
      percent: "-50%",
    });
    expect(computeDelta(5, 10, "ar")).toMatchObject({
      percent: new Intl.NumberFormat("ar", {
        style: "percent",
        maximumFractionDigits: 0,
        signDisplay: "exceptZero",
      }).format(-0.5),
    });
    // Under half a percent rounds to no change.
    expect(computeDelta(1001, 1000, "en")).toEqual({ kind: "same" });
    expect(computeDelta(999, 1000, "en")).toEqual({ kind: "same" });
    // Exactly half a percent rounds away from zero, both ways.
    expect(computeDelta(1005, 1000, "en")).toMatchObject({ percent: "+1%" });
    expect(computeDelta(995, 1000, "en")).toMatchObject({ percent: "-1%" });
    expect(computeDelta(10, 10, "en")).toEqual({ kind: "same" });
    // Nothing before: no percent to show.
    expect(computeDelta(3, 0, "en")).toEqual({ kind: "new" });
    expect(computeDelta(0, 0, "en")).toBeNull();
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

  it("formats the average AI cost of a reply, none without replies", () => {
    expect(formatCostPerReply(0.0003, 2, "en")).toBe("$0.00015");
    expect(formatCostPerReply(1.5, 3, "en")).toBe("$0.5");
    expect(formatCostPerReply(0, 0, "en")).toBeNull();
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
  const withAgent = {
    ...blank,
    agentCount: 1,
    agent: { id: "a", name: "Bot" },
  };

  it("starts with nothing done", () => {
    const steps = setupSteps(blank);
    expect(steps.map((s) => [s.id, s.state])).toEqual([
      ["create", "todo"],
      ["knowledge", "todo"],
      ["preview", "todo"],
      ["live", "todo"],
    ]);
    expect(setupComplete(steps)).toBe(false);
  });

  it("asks for knowledge after the agent exists, and waits for a visitor after publishing", () => {
    const steps = setupSteps({ ...withAgent, published: true });
    expect(steps.map((s) => [s.state, s.done])).toEqual([
      ["done", true],
      ["needs-knowledge", false],
      ["todo", false],
      ["waiting", false],
    ]);
  });

  it("says sources are still processing instead of asking for knowledge", () => {
    const knowledge = setupSteps({
      ...withAgent,
      knowledge: { ready: 0, processing: 1 },
    }).find((s) => s.id === "knowledge");
    expect(knowledge).toEqual({
      id: "knowledge",
      done: false,
      state: "processing",
    });
  });

  it("needs a publish before a widget visitor or WhatsApp counts", () => {
    const live = (data: Partial<SetupData>) =>
      setupSteps({ ...withAgent, ...data }).find((s) => s.id === "live");
    expect(live({ whatsappConnected: true })?.done).toBe(false);
    expect(live({ widgetSeenAt: "2030-01-01T00:00:00.000Z" })?.state).toBe(
      "todo",
    );
    expect(live({ published: true, whatsappConnected: true })).toEqual({
      id: "live",
      done: true,
      state: "done",
    });
  });

  it("is complete once there is knowledge, a preview and a widget visitor", () => {
    const steps = setupSteps({
      ...withAgent,
      knowledge: { ready: 2, processing: 0 },
      previewed: true,
      published: true,
      widgetSeenAt: "2030-01-01T00:00:00.000Z",
    });
    expect(steps.every((s) => s.done)).toBe(true);
    expect(setupComplete(steps)).toBe(true);
  });

  it("is complete with a connected WhatsApp number instead of the widget", () => {
    const steps = setupSteps({
      ...withAgent,
      knowledge: { ready: 1, processing: 0 },
      previewed: true,
      published: true,
      whatsappConnected: true,
    });
    expect(setupComplete(steps)).toBe(true);
  });
});
