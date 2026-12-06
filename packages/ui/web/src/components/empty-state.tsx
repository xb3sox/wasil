import { cn } from "@workspace/ui";

import { Card } from "#components/card";

import type { ReactNode } from "react";

interface EmptyStateProps extends Omit<React.ComponentProps<"div">, "title"> {
  readonly icon?: ReactNode;
  readonly title: string;
  readonly description?: string;
  /** Actions: a create CTA for a fresh list, "clear filters" for a filtered one. */
  readonly children?: ReactNode;
}

/** Centered card for empty, error and blocked states. */
function EmptyState({
  icon,
  title,
  description,
  children,
  className,
  ...props
}: EmptyStateProps) {
  return (
    <Card
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-center gap-4 border-dashed px-4 py-10 text-center",
        className,
      )}
      {...props}
    >
      {icon ? (
        <span
          aria-hidden
          className="bg-accent text-accent-foreground grid size-10 place-items-center rounded-lg [&_svg]:size-5"
        >
          {icon}
        </span>
      ) : null}
      <div className="flex flex-col gap-1">
        <h2 className="font-semibold">{title}</h2>
        {description ? (
          <p className="text-muted-foreground max-w-md text-sm">
            {description}
          </p>
        ) : null}
      </div>
      {children ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {children}
        </div>
      ) : null}
    </Card>
  );
}

export { EmptyState };
export type { EmptyStateProps };
