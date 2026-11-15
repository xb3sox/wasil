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
import type { MissionSnapshot } from "@/lib/mission/schema";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ChevronUp, RotateCcw } from "lucide-react";
import { MissionPanel } from "./mission-panel";

type StatusLineKey = MissionSnapshot["statusLineKey"];

/** statusLineKey → STATUS_DOT convention (semantic tokens only, no hex). */
const STATUS_DOT_CLS: Record<StatusLineKey, string> = {
  ready: "bg-success",
  blocked_critical: "bg-destructive",
  blocked: "bg-warning",
  in_progress: "bg-primary",
  early: "bg-secondary ring-1 ring-border",
};

export function MissionWidget() {
  const { t, lang } = useI18n();
  const [panelOpen, setPanelOpen] = React.useState(false);

  const q = useQuery({
    queryKey: ["mission"],
    queryFn: getMissionSnapshot,
    staleTime: 60_000,
    retry: 1,
  });

  const snap = q.data;
  const tally = snap?.summary.blockers;
  const showChip = !!tally && tally.total > 0;
  const productionBlocked = !!tally && tally.blocksProduction > 0;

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
            aria-label={t("mission.widget.open")}
            className="flex min-h-11 max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border bg-card/95 p-1.5 ps-3 shadow-lg outline-none backdrop-blur transition-opacity hover:opacity-90 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:min-h-9"
          >
            {snap ? (
              <>
                <span
                  className={cn("size-2.5 shrink-0 rounded-full", STATUS_DOT_CLS[snap.statusLineKey])}
                  aria-hidden
                />
                <span className="sr-only">{t(`mission.statusLine.${snap.statusLineKey}`)}</span>
                <span className="max-w-32 truncate text-xs font-semibold sm:max-w-44">{snap.product.name}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {q.isFetching ? "…" : `${new Intl.NumberFormat(lang === "ar" ? "ar-SA-u-nu-latn" : "en-US").format(snap.summary.delivery.percent)}%`}
                </span>
                {showChip && tally ? (
                  // <span> chip — Badge renders a <div>, invalid inside <button>.
                  <span
                    className={cn(
                      "flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums",
                      productionBlocked
                        ? "bg-destructive text-destructive-foreground"
                        : "bg-secondary text-secondary-foreground",
                    )}
                  >
                    {new Intl.NumberFormat(lang === "ar" ? "ar-SA-u-nu-latn" : "en-US").format(tally.total)}
                    <span className="sr-only">{t("mission.widget.blockers")}</span>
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
