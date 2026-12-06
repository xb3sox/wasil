/**
 * Analytics CSV export (issue #105). Pure, so the layout and the
 * formula-injection guard are unit-tested without a database.
 */
import { csvCell } from "../inbox/export-format";

import type { WorkspaceOverview } from "./service";

type ReportInput = Pick<
  WorkspaceOverview,
  "period" | "totals" | "previousTotals" | "csat" | "series"
> & { agentName: string | null };

const TOTALS = [
  ["conversations", "conversations"],
  ["handed_off", "handedOff"],
  ["ai_replies", "aiReplies"],
  ["unanswered", "unanswered"],
  ["leads", "leads"],
  ["appointments", "appointments"],
] as const;

const row = (cells: (string | number | null)[]) =>
  cells
    .map((cell) => (typeof cell === "number" ? String(cell) : csvCell(cell)))
    .join(",");

/**
 * Two tables, separated by a blank line: the period summary (metric, value,
 * the equal period before where there is one), then one row per UTC day.
 * CRLF line ends (RFC 4180).
 */
export function toAnalyticsCsv(report: ReportInput): string {
  const { period, totals, previousTotals, csat, series } = report;
  const lines = [
    row(["metric", "value", "previous_period"]),
    row(["from", period.from.toISOString(), null]),
    row(["until", period.until.toISOString(), null]),
    row(["time_zone", period.timeZone, null]),
    row(["agent", report.agentName ?? "all", null]),
    ...TOTALS.map(([label, key]) =>
      row([label, totals[key], previousTotals[key]]),
    ),
    row(["csat_up", csat.up, null]),
    row(["csat_down", csat.down, null]),
    "",
    row(["date", "conversations", "handed_off"]),
    ...series.map((day) => row([day.date, day.conversations, day.handedOff])),
  ];
  return `${lines.join("\r\n")}\r\n`;
}

/** `analytics-7d-2030-06-15.csv`, plus a slug of the agent's id when filtered. */
export function analyticsCsvFilename(
  days: number,
  until: Date,
  agentId: string | null,
): string {
  const lastDay = new Date(until.getTime() - 1).toISOString().slice(0, 10);
  const agent = agentId ? `-${agentId.replaceAll(/[^\w-]/g, "")}` : "";
  return `analytics-${days}d-${lastDay}${agent}.csv`;
}
