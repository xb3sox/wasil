"use client";

import { useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Button } from "@workspace/ui-web/button";
import { Calendar } from "@workspace/ui-web/calendar";
import { Icons } from "@workspace/ui-web/icons";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui-web/popover";

/**
 * The filter bar pattern (#287): a scrollable chip row with a scroll hint,
 * plus a localized date picker (shadcn Calendar + Popover — never a native
 * mm/dd/yyyy input). RTL-safe: the row scrolls in the inline direction.
 */

/** One filter chip. `active` chips carry the selected tint (one style). */
export function FilterChip({
  active,
  disabled,
  onClick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "focus-visible:outline-ring inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid disabled:pointer-events-none disabled:opacity-50",
        active
          ? "bg-accent text-accent-foreground border-accent"
          : "text-muted-foreground hover:text-foreground hover:bg-accent/50 bg-transparent",
      )}
    >
      {children}
    </button>
  );
}

/**
 * A localized date picker: the button shows the picked date (or "Any time");
 * the popover holds the Calendar. Arabic renders Arabic month names and an
 * RTL grid (the Calendar primitive mirrors its navigations in RTL).
 */
export function FilterDate({
  value,
  onChange,
  label,
}: {
  value: Date | null;
  onChange: (date: Date | null) => void;
  /** Accessible name for the trigger (label-in-name). */
  label: string;
}) {
  const { t, i18n } = useTranslation("dashboard");
  const [open, setOpen] = useState(false);
  const dateFormat = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium",
  });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className="h-7 shrink-0 gap-1.5 px-2.5 text-xs font-medium"
          />
        }
      >
        <Icons.Calendar aria-hidden className="size-3.5" />
        <span className="sr-only">{label}: </span>
        {value ? (
          <time dateTime={value.toISOString()} className="tabular-nums">
            {dateFormat.format(value)}
          </time>
        ) : (
          t("filters.anyTime")
        )}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <Calendar
          mode="single"
          selected={value ?? undefined}
          onSelect={(date) => {
            onChange(date ?? null);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
