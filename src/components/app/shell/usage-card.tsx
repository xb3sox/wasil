"use client";
// Sidebar usage card — error-retry row, messages meter and the upgrade link.
// The usage query and navigation live in AppShell. (ISSUE-089: extracted
// verbatim from app-shell.tsx — the return expression is a bare conditional,
// no JSX wrapper.)
//
// Task 5-a (kit sidebar): the card now lives in the kit's SidebarFooter —
// its own mx/mb margins became footer-relative w-full, and every branch
// hides on the icon rail (kit group-data utility) where the meter cannot
// fit; the topbar trial/quota banner still signals quota pressure there.
//
// Task 1-d (Wave P23): the meter is re-authored on the chatcn usage-meter
// pattern — a role="meter" bar with threshold states (primary → warning at
// 70% → destructive at 90%), a warn tick at the threshold so people can see
// how close they are before the color changes, and a scaleX fill that grows
// from the inline start (RTL-aware) with one quiet ≤200ms transition. All
// colors stay on WASIL tokens.

import type { UseQueryResult } from "@tanstack/react-query";
import type { Role, UsageSummary } from "@/lib/types";
import { can } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import type { PlanDef } from "@/lib/plans";
import { AlertTriangle, ArrowUpCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/** Where the bar turns amber (warnAt) and red (exhausted) — shared UsageMeter thresholds. */
const WARN_AT = 0.7;
const EXHAUSTED_AT = 0.9;

/**
 * chatcn usage-meter pattern, token-mapped: the fill scales from the inline
 * start (rtl:origin-right), the warn tick stays visible while the level is
 * still normal, and the state also rides data-usage-level + aria so it
 * survives grayscale and forced colors.
 */
function MeterBar({
  used,
  limit,
  label,
  valueText,
}: {
  used: number;
  limit: number;
  /** Accessible name (localized label of the metered resource). */
  label: string;
  /** Localized "used / limit" readout for assistive tech. */
  valueText: string;
}) {
  const fraction = limit > 0 ? used / limit : 0;
  const shown = Math.max(0, Math.min(1, fraction));
  const level = fraction >= EXHAUSTED_AT ? "exhausted" : fraction >= WARN_AT ? "warning" : "normal";
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={limit}
      aria-valuenow={Math.min(used, limit)}
      aria-valuetext={valueText}
      data-usage-level={level}
      className="relative h-1.5 w-full overflow-hidden rounded-full bg-muted"
    >
      <span
        className={cn(
          "block h-full w-full origin-start rounded-full rtl:origin-right",
          "transition-[transform,background-color] duration-200 motion-reduce:transition-none",
          level === "exhausted" ? "bg-destructive" : level === "warning" ? "bg-warning" : "bg-primary",
        )}
        style={{ transform: `scaleX(${shown})` }}
      />
      {/* The warning line — how close the user is before the bar turns amber. */}
      {level === "normal" ? (
        <span
          aria-hidden
          className="absolute inset-y-0 w-px bg-card"
          style={{ insetInlineStart: `${WARN_AT * 100}%` }}
        />
      ) : null}
    </div>
  );
}

export function UsageCard({
  usage,
  plan,
  activeRole,
  onUpgrade,
}: {
  usage: UseQueryResult<UsageSummary, Error>;
  plan: PlanDef | null;
  activeRole: Role | null;
  onUpgrade: () => void;
}) {
  const { t, lang } = useI18n();
  const usageRatio = usage.data ? usage.data.usedMessages / Math.max(1, usage.data.limitMessages) : 0;
  // Near-limit escalation: the card tints warm so the sidebar itself signals
  // quota pressure before the meter turns warning/destructive (parity with
  // the trial banner threshold in app-shell).
  const nearLimit = usageRatio >= 0.85;
  const HIDE_ON_RAIL = "w-full group-data-[collapsible=icon]:hidden";
  return (
    usage.isError ? (
        <div className={`${HIDE_ON_RAIL} flex items-center justify-between gap-2 rounded-xl border bg-card p-3 text-xs`}>
          <span className="flex min-w-0 items-center gap-1.5 text-destructive">
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
            {t("common.error")}
          </span>
          <button
            type="button"
            onClick={() => void usage.refetch()}
            className="shrink-0 rounded-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {t("common.retry")}
          </button>
        </div>
      ) : usage.isPending ? (
        // Shaped pending branch (was: rendered nothing → sidebar jumped on
        // resolve). Mirrors the loaded card's geometry: label bar + meter + hint.
        <div className={`${HIDE_ON_RAIL} rounded-xl border bg-card p-3`} aria-hidden>
          <div className="mb-2 flex items-center justify-between">
            <Skeleton className="h-3.5 w-16" />
            <Skeleton className="h-3.5 w-14" />
          </div>
          <Skeleton className="h-1.5 w-full rounded-full" />
          <Skeleton className="mt-2 h-3 w-24" />
        </div>
      ) : usage.data && (
        <div className={nearLimit ? `${HIDE_ON_RAIL} rounded-xl border border-warning/40 bg-warning/5 p-3` : `${HIDE_ON_RAIL} rounded-xl border bg-card p-3`}>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-semibold">{t("usage.messages")}</span>
            {/* Shared UsageMeter format — "used / limit" (Latin digits via fmtNumber). */}
            <span className="tabular-nums text-muted-foreground">
              {t("usage.ofLimit", { used: fmtNumber(usage.data.usedMessages, lang), limit: fmtNumber(usage.data.limitMessages, lang) })}
            </span>
          </div>
          {/* chatcn usage-meter pattern (Task 1-d) — was the shared compact
              UsageMeter: threshold states + warn tick + RTL-aware scaleX fill. */}
          <MeterBar
            used={usage.data.usedMessages}
            limit={usage.data.limitMessages}
            label={t("usage.messages")}
            valueText={t("usage.ofLimit", { used: fmtNumber(usage.data.usedMessages, lang), limit: fmtNumber(usage.data.limitMessages, lang) })}
          />
          <div className="mt-1 text-3xs text-muted-foreground">
            {plan && plan.priceSAR > 0
              ? `${lang === "en" ? plan.nameEn : plan.nameAr} · ${fmtNumber(plan.messagesPerMonth, lang)} ${t("common.perMonth")}`
              : t("plan.free")}
          </div>
          {nearLimit && can(activeRole, "ADMIN") && (
            // Real button (was a bare underlined link): min touch target and a
            // visible affordance on the highest-value conversion surface.
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onUpgrade}
              className="mt-2 w-full justify-center gap-1.5 border-warning/40 text-warning hover:bg-warning/10 hover:text-warning"
            >
              <ArrowUpCircle aria-hidden />
              {t("usage.upgrade")}
            </Button>
          )}
        </div>
      )
  );
}
