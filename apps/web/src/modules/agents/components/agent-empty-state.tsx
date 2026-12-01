import { Card } from "@workspace/ui-web/card";

import type { ReactNode } from "react";

export function AgentEmptyState({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <Card className="flex flex-col items-center gap-4 border-dashed px-4 py-10 text-center">
      <span
        aria-hidden
        className="bg-accent text-accent-foreground grid size-10 place-items-center rounded-lg [&_svg]:size-5"
      >
        {icon}
      </span>
      <div className="flex flex-col gap-1">
        <h2 className="font-semibold">{title}</h2>
        {description && (
          <p className="text-muted-foreground max-w-md text-sm">
            {description}
          </p>
        )}
      </div>
      {children}
    </Card>
  );
}
