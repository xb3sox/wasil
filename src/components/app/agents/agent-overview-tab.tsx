"use client";
import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { fmtNumber, percent } from "@/lib/format";
import type { AgentDTO } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { StatCard, SectionCard } from "@/components/shared/ui-bits";
import {
  CalendarDays, Check, MessageCircle, MessagesSquare, UserPlus, UserRoundCog,
} from "lucide-react";

/* ─────────────────────────── Overview tab ─────────────────────────── */

export function OverviewTab({
  agent,
  stats,
  loading,
}: {
  agent: AgentDTO;
  stats?: { conversations30d: number; messages30d: number; escalations30d: number; leads30d: number; appointments30d: number; coverage: number };
  loading: boolean;
}) {
  const { t, lang } = useI18n();
  const cov = Math.max(0, Math.min(1, typeof stats?.coverage === "number" ? (stats.coverage <= 1 ? stats.coverage : stats.coverage / 100) : 0));

  const actionChips = [
    agent.actions?.captureLead ? t("agents.actCaptureLead") : null,
    agent.actions?.appointmentBooking ? t("agents.actAppointment") : null,
    agent.actions?.escalateOnUnknown ? t("agents.actEscalate") : null,
  ].filter((x): x is string => Boolean(x));

  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <StatCard label={t("agents.statConversations")} value={fmtNumber(stats?.conversations30d ?? 0, lang)} icon={MessagesSquare} loading={loading} />
        <StatCard label={t("agents.statMessages")} value={fmtNumber(stats?.messages30d ?? 0, lang)} icon={MessageCircle} loading={loading} tone="primary" />
        <StatCard label={t("agents.statEscalations")} value={fmtNumber(stats?.escalations30d ?? 0, lang)} icon={UserRoundCog} loading={loading} tone="warning" />
        <StatCard label={t("agents.statLeads")} value={fmtNumber(stats?.leads30d ?? 0, lang)} icon={UserPlus} loading={loading} tone="success" />
        <StatCard label={t("nav.appointments")} value={fmtNumber(stats?.appointments30d ?? 0, lang)} icon={CalendarDays} loading={loading} />
      </div>

      <div className="rounded-xl border bg-card p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">{t("agents.coverage")}</span>
          <span className="text-sm font-bold tabular-nums text-primary">{percent(cov)}</span>
        </div>
        <Progress value={cov * 100} className="mt-2 h-2" aria-label={t("agents.coverage")} />
        <p className="mt-1.5 text-xs text-muted-foreground">{t("agents.coverageHint", { percent: percent(cov) })}</p>
      </div>

      <SectionCard title={t("agents.cfgTitle")}>
        <div>
          <CfgRow label={t("agents.cfgPurpose")}>{t(`agents.purpose${agent.purpose}`)}</CfgRow>
          <CfgRow label={t("agents.cfgTone")}>{t(`agents.tone${agent.tone}`)}</CfgRow>
          <CfgRow label={t("agents.cfgLanguage")}>{agent.defaultLanguage === "en" ? t("agents.langEn") : t("agents.langAr")}</CfgRow>
          <CfgRow label={t("agents.cfgLength")}>{t(`agents.rl${agent.responseLength}`)}</CfgRow>
          <CfgRow label={t("agents.cfgActions")}>
            {actionChips.length > 0 ? (
              actionChips.map((chip) => (
                <Badge key={chip} variant="secondary" className="gap-1">
                  <Check className="size-3" aria-hidden />
                  {chip}
                </Badge>
              ))
            ) : (
              <span className="text-muted-foreground">{t("agents.cfgNoActions")}</span>
            )}
          </CfgRow>
        </div>
      </SectionCard>
    </>
  );
}

function CfgRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 [&:not(:last-child)]:border-b">
      <span className="text-sm text-muted-foreground">{label}</span>
      <div className="flex flex-wrap items-center justify-end gap-1.5 text-sm font-medium">{children}</div>
    </div>
  );
}
