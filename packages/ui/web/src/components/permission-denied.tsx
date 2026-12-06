import { EmptyState } from "#components/empty-state";
import { Icons } from "#components/icons";

import type { ReactNode } from "react";

interface PermissionDeniedProps {
  readonly title: string;
  readonly description?: string;
  /** e.g. a link back to a page the member can use. */
  readonly children?: ReactNode;
  readonly className?: string;
}

/** The member's role cannot see or change this; says so instead of an error. */
function PermissionDenied({
  title,
  description,
  children,
  className,
}: PermissionDeniedProps) {
  return (
    <EmptyState
      icon={<Icons.Lock />}
      title={title}
      description={description}
      className={className}
    >
      {children}
    </EmptyState>
  );
}

export { PermissionDenied };
export type { PermissionDeniedProps };
