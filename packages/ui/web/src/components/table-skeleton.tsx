import { cn } from "@workspace/ui";

import { Skeleton } from "#components/skeleton";

interface TableSkeletonProps {
  /**
   * Localized "loading" text, read by screen readers only. Omit it inside
   * another status region: the skeleton is then hidden from assistive tech.
   */
  readonly label?: string;
  readonly rows?: number;
  readonly columns?: number;
  readonly className?: string;
}

/** A table-shaped placeholder: a header bar, then `rows` x `columns` cells. */
function TableSkeleton({
  label,
  rows = 6,
  columns = 5,
  className,
}: TableSkeletonProps) {
  const cells = Array.from({ length: columns }, (_, i) => i);
  return (
    <div
      role={label ? "status" : undefined}
      aria-hidden={label ? undefined : true}
      className={cn("bg-card overflow-hidden rounded-lg border", className)}
    >
      {label ? <span className="sr-only">{label}</span> : null}
      <div aria-hidden className="bg-muted/60 flex gap-4 border-b px-4 py-3">
        {cells.map((cell) => (
          <Skeleton key={cell} className="h-4 flex-1" />
        ))}
      </div>
      <div aria-hidden className="divide-y">
        {Array.from({ length: rows }, (_, row) => (
          <div key={row} data-skeleton-row className="flex gap-4 px-4 py-4">
            {cells.map((cell) => (
              <Skeleton
                key={cell}
                className={cn("h-4 flex-1", cell === 0 && "flex-[1.5]")}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export { TableSkeleton };
export type { TableSkeletonProps };
