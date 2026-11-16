"use client";
import * as React from "react";
import { cn } from "@/lib/utils";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Avatar as AvatarPrimitive, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner as SpinnerPrimitive } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ChartContainer } from "@/components/ui/chart";
import { Area, AreaChart } from "recharts";
import { useI18n } from "@/lib/i18n";
import type { AgentPurpose } from "@/lib/types";
import { AlertTriangle, CalendarDays, Headphones, Inbox, RotateCcw, Sparkles, TrendingUp, type LucideIcon } from "lucide-react";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 pb-1 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        {/* Wrap, not truncate — long Arabic subtitles/titles clipped mid-word
            in the old truncating h1; two lines beats lost content. */}
        <h1 className="text-xl font-bold tracking-tight rtl:tracking-normal sm:text-2xl">{title}</h1>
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

/** Inline loading spinner — thin wrapper over the shadcn Spinner primitive
 *  (primitive owns role="status" + aria-label). */
export function Spinner({ className }: { className?: string }) {
  return <SpinnerPrimitive className={className} />;
}

/** ── Shared control families (ISSUE-059) ─────────────────────────────────
 *  One component per previously-diverged family: FilterChips (was 3 chip
 *  grammars + 1 documented Select variant), IconChip (was 4 sizes).
 *  SearchField was retired by ISSUE-101 B1: every search box now composes
 *  the kit InputGroup primitives directly (addon icon + clear chip), so the
 *  geometry is owned by the kit itself instead of a wrapper here. */

export type FilterChipOption<V extends string> = { value: V; label: string };

/** Status/filter chip row — ToggleGroup(single) with rounded-full chip items.
 *  Wraps by default (pass scroll classes via className for long rows). Touch
 *  targets follow QA-10: min-h-11 mobile, min-h-9 desktop. */
export function FilterChips<V extends string>({
  value,
  onValueChange,
  options,
  label,
  className,
}: {
  value: V;
  onValueChange: (v: V) => void;
  options: readonly FilterChipOption<V>[];
  label: string;
  className?: string;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={value}
      // Guard prevents deselect-to-empty (type="single" allows unsetting).
      onValueChange={(v) => {
        if (v) onValueChange(v as V);
      }}
      className={cn("flex-wrap gap-1.5 rounded-none bg-transparent shadow-none", className)}
      aria-label={label}
    >
      {options.map((o) => (
        <ToggleGroupItem
          key={o.value}
          value={o.value}
          className="flex-none min-h-11 rounded-full px-3.5 text-xs font-medium first:rounded-full last:rounded-full data-[variant=outline]:border data-[variant=outline]:border-s data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-primary sm:min-h-9"
        >
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Tinted icon chip — the two-scale rule (DS-07): sm = size-8/size-4 icon,
 *  lg = size-10/size-5 icon. rounded-lg base; pass rounded-xl via className
 *  for section-level chips. */
export function IconChip({
  icon: Icon,
  size = "sm",
  tone = "primary",
  className,
}: {
  icon: React.ComponentType<{ className?: string }>;
  size?: "sm" | "lg";
  tone?: "primary" | "muted" | "warning" | "success";
  className?: string;
}) {
  const toneCls =
    tone === "muted"
      ? "bg-muted text-muted-foreground"
      : tone === "warning"
        ? "bg-warning/10 text-warning"
        : tone === "success"
          ? "bg-success/10 text-success"
          : "bg-primary/10 text-primary";
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-lg",
        size === "sm" ? "size-8" : "size-10",
        toneCls,
        className,
      )}
    >
      <Icon className={size === "sm" ? "size-4" : "size-5"} />
    </span>
  );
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

/** Shared destructive confirm-button styling (AlertDialogAction) — was duplicated 8×.
 *  Semantic tokens only (ISSUE-045): the kit's destructive button owns dark-mode
 *  handling, so no dark: override is needed here. */
export const destructiveDialogAction =
  "bg-destructive text-destructive-foreground hover:bg-destructive/90";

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
  spark,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: LucideIcon;
  loading?: boolean;
  tone?: "default" | "primary" | "warning" | "success";
  /** Optional mini trend line (ISSUE-101 B3): kit ChartContainer + AreaChart,
   *  axes off, dir pinned ltr (charts read left→old→new in both locales).
   *  Only pass a REAL per-day series from the analytics payload — cards
   *  without series data stay spark-free, no invented trends. */
  spark?: { label: string; color?: string; data: { v: number }[] };
}) {
  // useId carries colons — sanitize before embedding in an SVG url(#id).
  const gradientId = React.useId().replace(/:/g, "");
  const showSpark = !loading && !!spark && spark.data.length > 1;
  return (
    <Card className="card-hover gap-1 rounded-xl px-4 py-4 shadow-none">
      {/* CardHeader is a CSS grid — the old `flex-row justify-between` classes
          were dead (display:grid wins), stacking label and icon vertically and
          leaving every KPI card tall with dead horizontal space (ISSUE-093).
          The icon rides the kit's CardAction slot: one [1fr_auto] row. */}
      <CardHeader className="gap-1 px-0">
        <CardTitle className="text-xs font-medium text-muted-foreground">{label}</CardTitle>
        {Icon ? (
          <CardAction>
            <IconChip
              icon={Icon}
              size="sm"
              tone={tone === "default" ? "muted" : tone}
            />
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="px-0">
        {loading ? (
          <Skeleton className="h-7 w-16" />
        ) : (
          <div className="text-2xl font-bold tabular-nums">{value}</div>
        )}
        {hint ? <CardDescription className="mt-1 text-xs">{hint}</CardDescription> : null}
        {showSpark && spark ? (
          /* Decorative trend — the KPI value above carries the meaning, so
              the whole sparkline is aria-hidden. */
          <div dir="ltr" aria-hidden className="mt-2">
            <ChartContainer
              config={{ v: { label: spark.label, color: spark.color ?? "var(--chart-1)" } }}
              className="aspect-auto h-10 w-full"
            >
              <AreaChart data={spark.data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id={`spark-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-v)" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="var(--color-v)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <Area
                  type="monotone"
                  dataKey="v"
                  name={spark.label}
                  stroke="var(--color-v)"
                  strokeWidth={1.5}
                  fill={`url(#spark-${gradientId})`}
                />
              </AreaChart>
            </ChartContainer>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** Empty state over the shadcn Empty primitives. `compact` = inline variant for
 *  table/list "no rows" slots (smaller chip/tight spacing) — full variant is for
 *  page-level empties. */
export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  compact = false,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <Empty
      className={cn(
        compact
          ? "gap-0 rounded-xl border-0 bg-transparent p-4 py-8 md:p-4 md:py-8"
          : "gap-0 rounded-xl border border-dashed bg-card/50 p-6 py-14 md:p-6 md:py-14",
        className,
      )}
    >
      <EmptyHeader>
        <EmptyMedia
          variant="icon"
          className={cn(
            "bg-primary/10 text-primary",
            compact ? "size-10 rounded-xl" : "size-12 rounded-2xl",
          )}
        >
          <Icon className={compact ? "size-5" : "size-6"} />
        </EmptyMedia>
        <EmptyTitle className={compact ? "mt-3 text-sm font-semibold" : "mt-4 text-base font-semibold"}>
          {title}
        </EmptyTitle>
        {description ? (
          <EmptyDescription className={compact ? "max-w-sm text-xs" : "max-w-sm text-sm"}>
            {description}
          </EmptyDescription>
        ) : null}
      </EmptyHeader>
      {action ? <EmptyContent className="mt-4">{action}</EmptyContent> : null}
    </Empty>
  );
}

/** Full-page lazy-load spinner — the single loading affordance for dynamic()
 *  view chunks (was three copy-pasted border-circle spinners). `label` is
 *  REQUIRED: the role="status" region must never be nameless (A11Y-01). */
export function PageSpinner({ label }: { label: string }) {
  return (
    <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-busy="true">
      <SpinnerPrimitive className="size-8 text-muted-foreground" aria-hidden />
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** Shared load-error + retry block — the ONE query-failure affordance (ISSUE-057
 *  DS-03 rule: query-level failure renders ErrRetry). An Alert (destructive)
 *  callout; was re-drawn in 6+ shapes across views. `errorMessage` optionally
 *  surfaces the server error instead of the generic copy. */
export function ErrRetry({
  onRetry,
  className,
  errorMessage,
}: {
  onRetry: () => void;
  className?: string;
  errorMessage?: string;
}) {
  const { t } = useI18n();
  return (
    <Alert
      variant="destructive"
      className={cn(
        "flex flex-col items-center gap-3 rounded-xl border-dashed bg-card/50 px-6 py-10 text-center",
        className,
      )}
    >
      <AlertTriangle className="size-5" aria-hidden />
      <AlertTitle className="sr-only">{t("common.error")}</AlertTitle>
      <AlertDescription className="flex flex-col items-center gap-3">
        <p className="max-w-sm text-sm leading-relaxed text-muted-foreground" dir="auto">
          {errorMessage ?? t("common.errorDesc")}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={onRetry} className="min-h-11 min-w-28 sm:min-h-8">
          <RotateCcw className="size-3.5" aria-hidden />
          {t("common.retry")}
        </Button>
      </AlertDescription>
    </Alert>
  );
}

export function LoadingBlock({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-col gap-3", className)}>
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
  // Card scale owner — see DECISIONS.md D20 (ISSUE-060): app cards are
  // rounded-xl + p-4 content; pricing/marketing keep the rounded-2xl exception.
  return (
    <Card className={cn("gap-0 rounded-xl py-0 shadow-none", className)}>
      {(title || actions) && (
        <>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div className="min-w-0">
              {title ? <CardTitle className="text-sm font-semibold">{title}</CardTitle> : null}
              {subtitle ? <CardDescription className="mt-0.5 text-xs">{subtitle}</CardDescription> : null}
            </div>
            {actions ? <CardAction className="flex flex-wrap items-center gap-2">{actions}</CardAction> : null}
          </CardHeader>
          <Separator />
        </>
      )}
      <CardContent className={cn("p-4", contentClassName)}>{children}</CardContent>
    </Card>
  );
}

export function UsageMeter({
  label,
  used,
  limit,
  lang,
  compact = false,
  hideCounts = false,
}: {
  label: string;
  used: number;
  limit: number;
  lang: string;
  /** Sidebar-density variant: thinner bar, tighter header. */
  compact?: boolean;
  /** When the parent renders its own "used / limit" line (e.g. localized via
   *  usage.ofLimit), suppress this component's default counts row. */
  hideCounts?: boolean;
}) {
  const pct = Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
  const tone = pct >= 90 ? "bg-destructive" : pct >= 70 ? "bg-warning" : "bg-primary";
  const fmt = (n: number) => new Intl.NumberFormat(lang === "ar" ? "ar-SA-u-nu-latn" : "en-US").format(n);
  return (
    <div>
      {!hideCounts && (
        <div className={cn("mb-1.5 flex items-center justify-between text-xs", compact && "mb-1")}>
          <span className="font-medium">{label}</span>
          <span className="tabular-nums text-muted-foreground">
            {fmt(used)} / {fmt(limit)}
          </span>
        </div>
      )}
      <Progress
        value={pct}
        indicatorClassName={tone}
        className={cn("bg-muted", compact ? "h-1.5" : "h-2")}
        aria-label={label}
      />
    </div>
  );
}

// Curated dark-enough avatar backgrounds — white text keeps ≥ 4.5:1 contrast
// (hue-random light tones like yellow failed badly). Each render mixes a
// lighter top-light stop + darker bottom shade via color-mix, giving the
// gradient depth without a second hand-tuned palette.
const AVATAR_COLORS = [
  "oklch(0.45 0.09 195)",
  "oklch(0.42 0.08 260)",
  "oklch(0.40 0.09 150)",
  "oklch(0.42 0.10 25)",
  "oklch(0.40 0.08 310)",
  "oklch(0.38 0.05 80)",
];

/**
 * 1–2 fallback initials, best-practice derivation (ISSUE-052):
 * - Grapheme-safe: `Array.from` code points, never UTF-16 code units (`w[0]`
 *   splits surrogate pairs and would render half a glyph).
 * - Arabic definite article stripped before taking the letter, so
 *   "عبدالله الراشد" yields "عر" (meaningful) instead of "عا" (the bare
 *   alef-lam of "الراشد"). Only Arabic alef-lam is stripped — Latin "Al…"
 *   names are untouched — and only when the word has 3+ letters.
 * - Emails derive from the local part split on . _ - ("sara.w@…" → "SW")
 *   instead of swallowing "@…" junk into the second initial.
 */
function avatarInitials(name: string): string {
  const raw = name.trim();
  if (!raw) return "?";
  const source = raw.includes("@") ? raw.split("@")[0] : raw;
  let out = "";
  for (const word of source.split(/[\s._-]+/).filter(Boolean).slice(0, 2)) {
    const graphemes = Array.from(word);
    const hasArticle =
      graphemes.length > 2 && graphemes[0] === "ا" && graphemes[1] === "ل";
    out += (hasArticle ? graphemes[2] : graphemes[0]) ?? "";
  }
  return (out || "?").toUpperCase();
}

/** Deterministic initials avatar over the shadcn Avatar primitives.
 *  Sizing is a numeric prop (px) so the fallback font scales with the mark
 *  (0.35×, min 10px) instead of a fixed text-xs that reads wrong at 32–44px.
 *  Decorative by contract: every call site shows the person/org name as
 *  visible text next to it, so the whole mark is `aria-hidden`. */
export function Avatar({
  name,
  src,
  size = 36,
  className,
  seed,
}: {
  name: string;
  src?: string;
  /** Edge length in px; the fallback font-size derives from it. */
  size?: number;
  className?: string;
  /** Optional deterministic color seed (e.g. a record id). When omitted the
   *  color hashes `name`; rows whose display name is generic and identical
   *  ("زائر — مساعد المتجر") all collapse to one hue — seeding by id gives
   *  them varied, stable colors from the same curated palette. */
  seed?: string;
}) {
  const initials = avatarInitials(name);
  const idx = [...(seed ?? name)].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR_COLORS.length;
  const base = AVATAR_COLORS[idx];
  return (
    <AvatarPrimitive
      aria-hidden
      className={cn("shrink-0 ring-1 ring-inset ring-white/20", className)}
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.35)) }}
    >
      {src ? <AvatarImage src={src} alt="" referrerPolicy="no-referrer" /> : null}
      <AvatarFallback
        className="select-none font-bold text-white"
        style={{
          background: `linear-gradient(145deg, color-mix(in oklch, ${base}, white 14%), color-mix(in oklch, ${base}, black 14%))`,
        }}
      >
        {initials}
      </AvatarFallback>
    </AvatarPrimitive>
  );
}
