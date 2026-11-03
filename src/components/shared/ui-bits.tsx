"use client";
import * as React from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/lib/i18n";
import type { AgentPurpose } from "@/lib/types";
import { CalendarDays, Headphones, Inbox, Loader2, Sparkles, TrendingUp, type LucideIcon } from "lucide-react";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 pb-1 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h1 className="truncate text-xl font-bold tracking-tight rtl:tracking-normal sm:text-2xl">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** Purpose → icon used by agent cards, the wizard purpose picker, and the detail header. */
export const PURPOSE_ICON: Record<AgentPurpose, React.ComponentType<{ className?: string }>> = {
  SUPPORT: Headphones,
  SALES: TrendingUp,
  APPOINTMENTS: CalendarDays,
  GENERAL: Sparkles,
};

/** Inline loading spinner — replaces the copy-pasted border-circle <span> spinners. */
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-4 animate-spin", className)} aria-hidden />;
}

/** Conversation status → dot color, shared by overview + inbox (was duplicated with drift).
 *  Derived from STATUS_VARIANT semantics: default→primary, destructive→destructive (+pulse),
 *  warning→warning, secondary/outline-resolved→muted. */
export const STATUS_DOT: Record<string, string> = {
  AI_HANDLING: "bg-primary",
  ESCALATED: "bg-destructive animate-pulse",
  HUMAN_HANDLING: "bg-warning",
  WAITING: "bg-warning",
  OPEN: "bg-secondary ring-1 ring-border",
  RESOLVED: "bg-muted-foreground/40",
};

/** Shared destructive confirm-button styling (AlertDialogAction) — was duplicated 8×. */
export const destructiveDialogAction =
  "bg-destructive text-destructive-foreground hover:bg-destructive/90 dark:bg-destructive/60";

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline" | "success" | "warning"> = {
  ACTIVE: "success",
  READY: "success",
  CONNECTED: "success",
  CONFIRMED: "success",
  CONVERTED: "success",
  RESOLVED: "secondary",
  COMPLETED: "secondary",
  CONTACTED: "secondary",
  DRAFT: "outline",
  ARCHIVED: "outline",
  DISCONNECTED: "outline",
  CANCELLED: "outline",
  LOST: "outline",
  PENDING: "warning",
  PROCESSING: "warning",
  WAITING: "warning",
  REQUESTED: "warning",
  QUALIFIED: "warning",
  PAUSED: "warning",
  REJECTED: "destructive",
  FAILED: "destructive",
  ERROR: "destructive",
  ESCALATED: "destructive",
  OPEN: "default",
  AI_HANDLING: "default",
  HUMAN_HANDLING: "default",
  NEW: "default",
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const { t } = useI18n();
  const variant = STATUS_VARIANT[status] ?? "secondary";
  return (
    <Badge variant={variant} className="whitespace-nowrap">
      {label ?? t(`status.${status}`)}
    </Badge>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  loading,
  tone = "default",
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: LucideIcon;
  loading?: boolean;
  tone?: "default" | "primary" | "warning" | "success";
}) {
  const toneCls =
    tone === "primary"
      ? "bg-primary/10 text-primary"
      : tone === "warning"
        ? "bg-warning/10 text-warning"
        : tone === "success"
          ? "bg-success/10 text-success"
          : "bg-muted text-muted-foreground";
  return (
    <div className="card-hover rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-muted-foreground">{label}</span>
        {Icon ? (
          <span className={cn("flex size-8 items-center justify-center rounded-lg", toneCls)}>
            <Icon className="size-4" />
          </span>
        ) : null}
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-7 w-16" />
      ) : (
        <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
      )}
      {hint ? <div className="mt-1 text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card/50 px-6 py-14 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <Icon className="size-6" />
      </span>
      <h3 className="mt-4 text-base font-semibold">{title}</h3>
      {description ? <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function LoadingBlock({ className }: { className?: string }) {
  return (
    <div className={cn("space-y-3", className)}>
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

export function SectionCard({
  title,
  subtitle,
  actions,
  children,
  className,
  contentClassName,
}: {
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <section className={cn("rounded-xl border bg-card", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <div>
            {title ? <h2 className="text-sm font-semibold">{title}</h2> : null}
            {subtitle ? <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p> : null}
          </div>
          {actions}
        </header>
      )}
      <div className={cn("p-4", contentClassName)}>{children}</div>
    </section>
  );
}

export function UsageMeter({
  label,
  used,
  limit,
  lang,
}: {
  label: string;
  used: number;
  limit: number;
  lang: string;
}) {
  const pct = Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
  const tone = pct >= 90 ? "bg-destructive" : pct >= 70 ? "bg-warning" : "bg-primary";
  const fmt = (n: number) => new Intl.NumberFormat(lang === "ar" ? "ar-SA-u-nu-latn" : "en-US").format(n);
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {fmt(used)} / {fmt(limit)}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className={cn("h-full rounded-full transition-all", tone)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// Curated dark-enough avatar backgrounds — white text keeps ≥ 4.5:1 contrast
// (hue-random light tones like yellow failed badly).
const AVATAR_COLORS = [
  "oklch(0.45 0.09 195)",
  "oklch(0.42 0.08 260)",
  "oklch(0.40 0.09 150)",
  "oklch(0.42 0.10 25)",
  "oklch(0.40 0.08 310)",
  "oklch(0.38 0.05 80)",
];

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  const idx = [...name].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR_COLORS.length;
  return (
    <span
      className={cn("flex size-9 shrink-0 select-none items-center justify-center rounded-full text-xs font-bold text-white", className)}
      style={{ background: AVATAR_COLORS[idx] }}
      aria-hidden
    >
      {initials}
    </span>
  );
}
