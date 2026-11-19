"use client";
// Mission Control floating widget (ISSUE-098 / Task 7-a) — a session-wide pill
// pinned to the bottom-END edge (logical `end-4`, direction-safe), above
// content (z-40) and below dialogs (z-50). Owns the panel open-state and the
// ["mission"] query; MissionPanel shares the same cache entry so opening the
// sheet never refetches. Motion law ISSUE-082: no entrance/ambient animation —
// the hero owns the one motion moment (the loading pulse dot is a state
// indicator, not decoration).

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { getMissionSnapshot } from "@/lib/api";
import { numberLocale } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ChevronUp, RotateCcw, ShieldCheck } from "lucide-react";
import { MissionPanel } from "./mission-panel";
import { STATUS_DOT_CLS } from "./status";

export function MissionWidget() {
  const { t, lang } = useI18n();
  // Panel open-state is session-level (ISSUE-105) so the ⌘K palette can raise
  // it; the widget remains the sole renderer of the panel.
  const panelOpen = useApp((s) => s.missionOpen);
  const setPanelOpen = useApp((s) => s.setMissionOpen);

  const q = useQuery({
    queryKey: ["mission"],
    queryFn: getMissionSnapshot,
    staleTime: 60_000,
    // Live-ish state (task spec §10): reconcile-driven changes land within a
    // minute without a remount; focus refetch catches laptop wakeups.
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: 1,
  });

  const snap = q.data;
  const tally = snap?.summary.blockers;
  const critical = tally?.critical ?? 0;
  const showChip = !!tally && tally.total > 0;
  const alarming = critical > 0 || (tally?.blocksProduction ?? 0) > 0;
  const fmt = (v: number) => new Intl.NumberFormat(numberLocale(lang)).format(v);
  // Widget answer set (task §7-a): name · status · VERIFIED progress (not raw
  // delivery) · critical blocker count · current activity (next action).
  const label = snap
    ? `${snap.product.name} — ${t(`mission.statusLine.${snap.statusLineKey}`)}${snap.nextAction ? ` — ${snap.nextAction.title}` : ""}`
    : t("mission.widget.open");

  return (
    <>
      <div className="fixed bottom-4 end-4 z-40">
        {q.isError ? (
          // Error pill: destructive dot (tooltip = localized "unavailable") +
          // a compact refetch icon button. Opening the sheet still works —
          // the panel renders the shared ErrRetry affordance.
          <div className="flex items-center gap-0.5 rounded-full border bg-card/95 p-1 shadow-lg backdrop-blur">
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => setPanelOpen(true)}
                  aria-label={t("mission.widget.open")}
                  aria-haspopup="dialog"
                  aria-expanded={panelOpen}
                  aria-controls="mission-panel-sheet"
                  className="flex size-11 items-center justify-center rounded-full outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:size-9"
                >
                  <span className="size-2.5 rounded-full bg-destructive" aria-hidden />
                </button>
              </TooltipTrigger>
              <TooltipContent>{t("mission.widget.unavailable")}</TooltipContent>
            </Tooltip>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => void q.refetch()}
              aria-label={t("mission.widget.retry")}
              className="size-11 rounded-full sm:size-9"
            >
              <RotateCcw />
            </Button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setPanelOpen(true)}
            aria-label={label}
            aria-haspopup="dialog"
            aria-expanded={panelOpen}
            aria-controls="mission-panel-sheet"
            className="flex min-h-11 max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border bg-card/95 p-1.5 ps-3 shadow-lg outline-none backdrop-blur transition-opacity hover:opacity-90 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:min-h-9"
          >
            {snap ? (
              <>
                <span
                  className={cn("size-2.5 shrink-0 rounded-full", STATUS_DOT_CLS[snap.statusLineKey])}
                  aria-hidden
                />
                <span className="sr-only">{t(`mission.statusLine.${snap.statusLineKey}`)}</span>
                <span dir="auto" className="max-w-32 truncate text-xs font-semibold sm:max-w-44">{snap.product.name}</span>
                {/* VERIFIED share of done work — the spec's "verified progress";
                    raw delivery stays a panel-only dimension. Stale value is
                    kept during background refetch (no flicker to "…"). */}
                <span className="shrink-0 whitespace-nowrap text-xs tabular-nums">
                  <span className="font-semibold">{fmt(snap.summary.verification.percent)}%</span>{" "}
                  <span className="text-2xs text-muted-foreground">{t("mission.widget.verified")}</span>
                  <span className="sr-only">{t("mission.section.verification")}</span>
                </span>
                {/* Production readiness — the spec's widget answer set (§3-A)
                    includes it; desktop-only so mobile stays uncluttered. */}
                <span
                  className="hidden shrink-0 items-center gap-1 whitespace-nowrap text-xs tabular-nums text-muted-foreground sm:flex"
                  title={t("mission.section.readiness")}
                >
                  <ShieldCheck className="size-3.5 shrink-0" aria-hidden />
                  <span className="font-medium text-foreground">{fmt(snap.summary.readiness.percent)}%</span>
                  <span className="sr-only">{t("mission.section.readiness")}</span>
                </span>
                {snap.nextAction ? (
                  // Current activity — the next-best action, truncated; full
                  // text lives in the panel and this button's accessible name.
                  <span dir="auto" className="hidden max-w-44 truncate text-2xs text-muted-foreground lg:block">
                    {t("mission.widget.next")}: {snap.nextAction.title}
                  </span>
                ) : null}
                {showChip && tally ? (
                  // <span> chip — Badge renders a <div>, invalid inside <button>.
                  // Critical count first (the spec data point); falls back to
                  // the open total. Destructive when critical or production-blocking.
                  <span
                    className={cn(
                      "flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-2xs font-semibold tabular-nums",
                      alarming ? "bg-destructive text-destructive-foreground" : "bg-secondary text-secondary-foreground",
                    )}
                  >
                    {fmt(critical > 0 ? critical : tally.total)}
                    <span className="sr-only">
                      {critical > 0 ? t("mission.blocker.criticalityCritical") : t("mission.widget.blockers")}
                    </span>
                  </span>
                ) : null}
              </>
            ) : (
              // Loading — subtle pulse dot only, no fake numbers.
              <span className="size-2.5 rounded-full bg-muted-foreground/40 animate-pulse" aria-hidden />
            )}
            <ChevronUp className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        )}
      </div>
      <MissionPanel open={panelOpen} onOpenChange={setPanelOpen} />
    </>
  );
}
