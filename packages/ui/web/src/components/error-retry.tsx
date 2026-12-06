"use client";

import { Button } from "#components/button";
import { EmptyState } from "#components/empty-state";
import { Icons } from "#components/icons";

interface ErrorRetryProps {
  readonly title: string;
  readonly description?: string;
  readonly retryLabel: string;
  readonly onRetry: () => void;
  readonly className?: string;
}

/** A failed load, announced to assistive tech, with a retry action. */
function ErrorRetry({
  title,
  description,
  retryLabel,
  onRetry,
  className,
}: ErrorRetryProps) {
  return (
    <EmptyState
      role="alert"
      icon={<Icons.TriangleAlert />}
      title={title}
      description={description}
      className={className}
    >
      <Button variant="outline" onClick={onRetry}>
        {retryLabel}
      </Button>
    </EmptyState>
  );
}

export { ErrorRetry };
export type { ErrorRetryProps };
