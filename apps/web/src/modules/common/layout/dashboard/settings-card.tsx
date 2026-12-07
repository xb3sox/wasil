import { cn } from "@workspace/ui";

import type { ComponentProps } from "react";

interface SettingsCardProps extends ComponentProps<"section"> {
  readonly variant?: "default" | "destructive";
  readonly disabled?: boolean;
}

export function SettingsCard({
  className,
  variant = "default",
  disabled,
  ...props
}: SettingsCardProps) {
  return (
    <section
      data-variant={variant}
      data-disabled={disabled || undefined}
      className={cn(
        "group/settings grid w-full min-w-0 items-start gap-x-8 gap-y-4 border-bs py-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]",
        // The danger zone stays quiet (#292): a red rule and title, no tinted box.
        "data-[variant=destructive]:border-destructive/40",
        className,
      )}
      {...props}
    />
  );
}

export function SettingsCardHeader({
  className,
  ...props
}: ComponentProps<"header">) {
  return (
    <header
      className={cn(
        "min-w-0 space-y-1.5 lg:col-start-1 lg:row-span-2",
        className,
      )}
      {...props}
    />
  );
}

export function SettingsCardTitle({
  children,
  className,
  ...props
}: ComponentProps<"h2">) {
  return (
    <h2
      className={cn(
        "font-heading group-data-[disabled=true]/settings:text-muted-foreground group-data-[variant=destructive]/settings:text-destructive text-base font-semibold",
        className,
      )}
      {...props}
    >
      {children}
    </h2>
  );
}

export function SettingsCardDescription({
  className,
  ...props
}: ComponentProps<"p">) {
  return (
    <p className={cn("text-muted-foreground text-sm", className)} {...props} />
  );
}

export function SettingsCardContent({
  className,
  ...props
}: ComponentProps<"div">) {
  return <div className={cn("min-w-0 lg:col-start-2", className)} {...props} />;
}

export function SettingsCardFooter({
  className,
  ...props
}: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "text-muted-foreground flex min-w-0 flex-wrap items-center justify-between gap-3 text-sm lg:col-start-2",
        className,
      )}
      {...props}
    />
  );
}

/**
 * The danger zone's actions: outline buttons in the destructive colour, the
 * same style on every settings page (#292). A confirm dialog guards each.
 */
export const dangerButtonClassName =
  "border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive dark:border-destructive/50 dark:hover:bg-destructive/20";

interface DangerZoneItemProps {
  readonly title: string;
  readonly description: React.ReactNode;
  readonly action: React.ReactNode;
}

/** One action in the danger zone: what it does, then its button. */
export function DangerZoneItem({
  title,
  description,
  action,
}: DangerZoneItemProps) {
  return (
    <div className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="text-sm font-medium">{title}</h3>
        <div className="text-muted-foreground text-sm">{description}</div>
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  );
}
