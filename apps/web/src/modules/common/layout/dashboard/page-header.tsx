"use client";

import { cn } from "@workspace/ui";

/**
 * The dashboard page header system (#287): title (h1), optional description,
 * optional status badge, the primary action on the inline-end, and tabs
 * BELOW the title. Every dashboard page leads with this component so headers
 * stop drifting (same rhythm, same order, same type scale).
 *
 * Action weights (the one rule): the page's primary action renders filled
 * (`<Button>` default), secondary outline, tertiary ghost — never a text
 * link for a primary action.
 */
export function PageHeader({
  title,
  description,
  status,
  action,
  tabs,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** A status `Badge` beside the title (one tinted style per state). */
  status?: React.ReactNode;
  /** The page's primary action zone on the inline-end. */
  action?: React.ReactNode;
  /** Tabs rendered below the title, never above it. */
  tabs?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex w-full flex-col gap-4", className)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="font-heading text-2xl font-semibold text-pretty sm:text-3xl">
              {title}
            </h1>
            {status}
          </div>
          {description ? (
            <p className="text-muted-foreground text-sm text-pretty">
              {description}
            </p>
          ) : null}
        </div>
        {action ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {action}
          </div>
        ) : null}
      </div>
      {tabs ? (
        <div className="-mx-1 overflow-x-auto px-1 pb-1">{tabs}</div>
      ) : null}
    </header>
  );
}
