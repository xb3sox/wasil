"use client";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";
import { Label } from "@workspace/ui-web/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui-web/select";

import {
  FilterChip,
  FilterDate,
} from "~/modules/common/layout/dashboard/filter-bar";

const ALL = "all";

/** "All" plus one chip per status; the selected chip is the active filter
 * (#289: the #287 filter-bar pattern — scrollable, one selected tint). */
export function StatusChips<T extends string>({
  statuses,
  value,
  onChange,
  label,
  labelOf,
}: {
  statuses: readonly T[];
  value: T | undefined;
  onChange: (value: T | undefined) => void;
  label: string;
  labelOf: (status: T) => string;
}) {
  const { t } = useTranslation("dashboard");
  return (
    <div
      role="toolbar"
      aria-label={label}
      className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5"
    >
      <FilterChip active={value === undefined} onClick={() => onChange(undefined)}>
        {t("records.all")}
      </FilterChip>
      {statuses.map((status) => (
        <FilterChip
          key={status}
          active={value === status}
          onClick={() => onChange(value === status ? undefined : status)}
        >
          {labelOf(status)}
        </FilterChip>
      ))}
    </div>
  );
}

export function SearchField({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
}) {
  return (
    <div className="relative min-w-0 flex-1 sm:max-w-xs">
      <Icons.Search
        aria-hidden
        className="text-muted-foreground pointer-events-none absolute inset-y-0 start-3 my-auto size-4"
      />
      <Input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className="ps-9"
        maxLength={120}
      />
    </div>
  );
}

export function AgentSelect({
  agents,
  value,
  onChange,
}: {
  agents: readonly { id: string; name: string }[];
  value: string | undefined;
  onChange: (value: string | undefined) => void;
}) {
  const { t } = useTranslation("dashboard");
  const items = [
    { value: ALL, label: t("records.allAgents") },
    ...agents.map((agent) => ({ value: agent.id, label: agent.name })),
  ];
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor="records-agent-filter" className="text-xs">
        {t("records.agent")}
      </Label>
      <Select
        items={items}
        value={value ?? ALL}
        onValueChange={(next) =>
          onChange(!next || next === ALL ? undefined : next)
        }
      >
        <SelectTrigger id="records-agent-filter" className="w-full sm:w-48">
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="start">
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Local calendar day of a Date, as the `YYYY-MM-DD` the filter range uses
 * (never `toISOString().slice(0, 10)`: that is a UTC day and shifts by the
 * local timezone — Riyadh is UTC+3, so "today" would come back yesterday). */
function calendarDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function parseDay(day: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** A localized from–to range picker (#289: the #287 `FilterDate` pattern —
 * Popover + Calendar with locale month names and an RTL grid; the native
 * mm/dd/yyyy inputs are banned). */
export function DateRangeFilter({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (next: { from: string; to: string }) => void;
}) {
  const { t } = useTranslation("dashboard");
  const fromDate = parseDay(from);
  const toDate = parseDay(to);
  return (
    <div
      role="group"
      aria-label={`${t("records.from")} – ${t("records.to")}`}
      className="flex shrink-0 items-center gap-1"
    >
      <FilterDate
        label={t("records.from")}
        value={fromDate}
        onChange={(next) =>
          onChange({
            from: next ? calendarDay(next) : "",
            // Picking a start after the end clears the end, never an empty range.
            to: next && toDate && next > toDate ? "" : to,
          })
        }
      />
      <span aria-hidden className="text-muted-foreground px-0.5 text-xs">
        –
      </span>
      <FilterDate
        label={t("records.to")}
        value={toDate}
        onChange={(next) =>
          onChange({
            // Picking an end before the start clears the start, never an empty range.
            from: next && fromDate && next < fromDate ? "" : from,
            to: next ? calendarDay(next) : "",
          })
        }
      />
    </div>
  );
}
