import { describe, expect, it } from "vitest";

import { analyticsCsvFilename, toAnalyticsCsv } from "./export";

const totals = {
  conversations: 3,
  handedOff: 1,
  leads: 2,
  appointments: 0,
  aiReplies: 5,
  unanswered: 1,
  aiModelReplies: 4,
  aiCostUsd: 0.02,
  aiCredits: 6,
};

describe("analytics CSV (issue #105)", () => {
  it("writes the summary then one row per day, CRLF ended", () => {
    const csv = toAnalyticsCsv({
      period: {
        days: 7,
        from: new Date("2030-06-09T00:00:00.000Z"),
        until: new Date("2030-06-16T00:00:00.000Z"),
        previousFrom: new Date("2030-06-02T00:00:00.000Z"),
        timeZone: "UTC",
      },
      totals,
      previousTotals: { ...totals, conversations: 1 },
      csat: { up: 4, down: 1 },
      series: [{ date: "2030-06-15", conversations: 3, handedOff: 1 }],
      agentName: '+Sales, "VIP"',
    });
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(csv.split("\r\n")).toEqual([
      "metric,value,previous_period",
      "from,2030-06-09T00:00:00.000Z,",
      "until,2030-06-16T00:00:00.000Z,",
      "time_zone,UTC,",
      `agent,"'+Sales, ""VIP""",`,
      "conversations,3,1",
      "handed_off,1,1",
      "ai_replies,5,5",
      "unanswered,1,1",
      "leads,2,2",
      "appointments,0,0",
      "csat_up,4,",
      "csat_down,1,",
      "",
      "date,conversations,handed_off",
      "2030-06-15,3,1",
      "",
    ]);
  });

  it("names the file by period, last day and agent", () => {
    const until = new Date("2030-06-16T00:00:00.000Z");
    expect(analyticsCsvFilename(30, until, null)).toBe(
      "analytics-30d-2030-06-15.csv",
    );
    expect(analyticsCsvFilename(7, until, 'ab"c/1')).toBe(
      "analytics-7d-2030-06-15-abc1.csv",
    );
  });
});
