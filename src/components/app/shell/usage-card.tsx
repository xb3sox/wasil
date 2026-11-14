"use client";
// Sidebar usage card — error-retry row, messages meter and the upgrade link.
// The usage query and navigation live in AppShell. (ISSUE-089: extracted
// verbatim from app-shell.tsx — the return expression is a bare conditional,
// no JSX wrapper.)

import type { UseQueryResult } from "@tanstack/react-query";
import type { Role, UsageSummary } from "@/lib/types";
import { can } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import { UsageMeter } from "@/components/shared/ui-bits";
import type { PlanDef } from "@/lib/plans";
import { AlertTriangle } from "lucide-react";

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
  return (
    usage.isError ? (
        <div className="mx-3 mb-4 flex items-center justify-between gap-2 rounded-xl border bg-card p-3 text-xs">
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
      ) : usage.data && (
        <div className="mx-3 mb-4 rounded-xl border bg-card p-3">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-semibold">{t("usage.messages")}</span>
            {/* Shared UsageMeter format — "used / limit" (Latin digits via fmtNumber). */}
            <span className="tabular-nums text-muted-foreground">
              {t("usage.ofLimit", { used: fmtNumber(usage.data.usedMessages, lang), limit: fmtNumber(usage.data.limitMessages, lang) })}
            </span>
          </div>
          {/* Shared UsageMeter (compact) — was a hand-rolled bare-div mirror. */}
          <UsageMeter
            label={t("usage.messages")}
            used={usage.data.usedMessages}
            limit={usage.data.limitMessages}
            lang={lang}
            compact
            hideCounts
          />
          <div className="mt-1 text-3xs text-muted-foreground">
            {plan && plan.priceSAR > 0
              ? `${lang === "en" ? plan.nameEn : plan.nameAr} · ${fmtNumber(plan.messagesPerMonth, lang)} ${t("common.perMonth")}`
              : t("plan.free")}
          </div>
          {usageRatio > 0.85 && can(activeRole, "ADMIN") && (
            <button
              type="button"
              onClick={onUpgrade}
              className="mt-1.5 rounded-sm text-2xs font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {t("usage.upgrade")}
            </button>
          )}
        </div>
      )
  );
}