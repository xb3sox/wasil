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
        "data-[variant=destructive]:border-destructive/30 data-[variant=destructive]:bg-destructive/5 data-[variant=destructive]:rounded-lg data-[variant=destructive]:border data-[variant=destructive]:px-5",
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
