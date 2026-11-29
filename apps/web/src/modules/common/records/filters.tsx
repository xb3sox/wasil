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

const ALL = "all";

/** "All" plus one chip per status; the pressed chip is the active filter. */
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
      role="group"
      aria-label={label}
      className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
    >
      <Button
        size="sm"
        variant={value === undefined ? "default" : "outline"}
        aria-pressed={value === undefined}
        onClick={() => onChange(undefined)}
      >
        {t("records.all")}
      </Button>
      {statuses.map((status) => (
        <Button
          key={status}
          size="sm"
          variant={value === status ? "default" : "outline"}
          aria-pressed={value === status}
          onClick={() => onChange(status)}
        >
          {labelOf(status)}
        </Button>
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
  return (
    <div className="flex items-end gap-2">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Label htmlFor="records-from" className="text-xs">
          {t("records.from")}
        </Label>
        <Input
          id="records-from"
          type="date"
          value={from}
          max={to || undefined}
          onChange={(e) => onChange({ from: e.target.value, to })}
          className="sm:w-40"
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Label htmlFor="records-to" className="text-xs">
          {t("records.to")}
        </Label>
        <Input
          id="records-to"
          type="date"
          value={to}
          min={from || undefined}
          onChange={(e) => onChange({ from, to: e.target.value })}
          className="sm:w-40"
        />
      </div>
    </div>
  );
}
