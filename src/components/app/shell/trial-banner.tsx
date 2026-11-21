"use client";
// Trial/quota banner — ROW RENDERING only. The banner computation and the
// dismissedBanner state stay in AppShell (only rendering moved, so dismissal
// cannot re-surface a computed banner).

import { useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { AlertTriangle, OctagonAlert, X } from "lucide-react";

export type Banner = { kind: string; tone: "destructive" | "warning"; body: string; cta?: boolean; progress?: number };

export function TrialBanner({
  banner,
  onDismiss,
  canUpgrade,
}: {
  banner: Banner;
  onDismiss: () => void;
  canUpgrade: boolean;
}) {
  const { t } = useI18n();
  const navigate = useApp((s) => s.navigate);
  const DestructiveIcon = OctagonAlert;
  return (
          <div
            role={banner.tone === "destructive" ? "alert" : "status"}
            className={cn(
              "animate-in fade-in slide-in-from-top-2 flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2.5 text-sm duration-200 sm:px-6",
              banner.tone === "destructive"
                ? "border-destructive/30 bg-destructive/10 text-destructive"
                : "border-warning/30 bg-warning/10 text-warning",
            )}
          >
            {/* Distinct glyphs: expired/blocked = octagon-alert, quota warn = triangle. */}
            {banner.tone === "destructive" ? <DestructiveIcon className="size-4 shrink-0" aria-hidden /> : <AlertTriangle className="size-4 shrink-0" aria-hidden />}
            <span className="min-w-0 flex-1 font-medium" dir="auto">
              {banner.body}
            </span>
            {banner.kind === "quota" && (
              <Progress
                aria-hidden
                value={banner.progress ?? 0}
                indicatorClassName="bg-warning"
                className="hidden h-1.5 w-28 shrink-0 bg-warning/25 sm:block"
              />
            )}
            {banner.cta && canUpgrade && (
              <Button
                size="sm"
                variant={banner.tone === "destructive" ? "destructive" : "outline"}
                onClick={() => navigate("billing")}
              >
                {t("usage.upgrade")}
              </Button>
            )}
            <button
              type="button"
              onClick={onDismiss}
              aria-label={t("common.close")}
              className="-me-1 flex size-10 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
  );
}
