"use client";
// Mission Control side panel (ISSUE-098 / Task 7-a) — the expandable Sheet
// behind the floating widget. Progressive disclosure: essentials first (status
// → next action → dimensions), ranked detail after (blockers → gates →
// roadmap → activity). Shares the widget's ["mission"] cache entry — one
// fetch, two consumers. Direction-aware Sheet side (rtl docks left), logical
// utilities only; SectionCard rhythm per ADR D20 (rounded-xl + p-4).

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { getMissionSnapshot } from "@/lib/api";
import type {
  MilestoneStatus, MilestoneView, MissionSnapshot, StatusCounts, TaskStatus,
} from "@/lib/mission/schema";
import { useI18n } from "@/lib/i18n";
import { fmtRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from "@/components/ui/accordion";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";
import { EmptyState, ErrRetry, SectionCard } from "@/components/shared/ui-bits";
import {
  CheckCircle2, Circle, CircleAlert, CircleDashed, HelpCircle, Inbox, Minus, XCircle,
  type LucideIcon,
} from "lucide-react";
import { EV_ENV_KEY, EV_RESULT_KEY, MS_VARIANT, STATUS_DOT_CLS, AGENT_DOT_CLS, RISK_IMPACT_DOT, RISK_STATUS_VARIANT } from "./status";

// ───────────────────────── vocabulary maps (semantic tokens only) ─────────────────────────

/** Milestone status → Badge variant — SHARED map in ./status.ts (ISSUE-099). */

const MS_KEY: Record<MilestoneStatus, string> = {
  verified: "mission.status.verified",
  implemented: "mission.status.implemented",
  "in-progress": "mission.status.inProgress",
  blocked: "mission.status.blocked",
  "not-started": "mission.status.notStarted",
  unknown: "mission.status.unknown",
  "n-a": "mission.status.na",
};

const CRIT_DOT: Record<"critical" | "high" | "medium" | "low", string> = {
  critical: "bg-destructive",
  high: "bg-warning",
  medium: "bg-primary",
  low: "bg-muted-foreground/40",
};

const CRIT_KEY: Record<"critical" | "high" | "medium" | "low", string> = {
  critical: "mission.blocker.criticalityCritical",
  high: "mission.blocker.criticalityHigh",
  medium: "mission.blocker.criticalityMedium",
  low: "mission.blocker.criticalityLow",
};

// ── risk + agent vocab (ISSUE-105) — enum → i18n key, explicit (no string math)
const RISK_CAT_KEY: Record<string, string> = {
  architectural: "mission.risk.catArchitectural",
  "technical-debt": "mission.risk.catTechnicalDebt",
  security: "mission.risk.catSecurity",
  "third-party": "mission.risk.catThirdParty",
  "data-migration": "mission.risk.catDataMigration",
  "breaking-change": "mission.risk.catBreakingChange",
  infrastructure: "mission.risk.catInfrastructure",
  performance: "mission.risk.catPerformance",
  cost: "mission.risk.catCost",
  operational: "mission.risk.catOperational",
  legal: "mission.risk.catLegal",
};

const RISK_PROB_KEY: Record<string, string> = {
  low: "mission.risk.probLow",
  medium: "mission.risk.probMedium",
  high: "mission.risk.probHigh",
};

const RISK_IMPACT_KEY: Record<string, string> = {
  low: "mission.risk.impactLow",
  medium: "mission.risk.impactMedium",
  high: "mission.risk.impactHigh",
  critical: "mission.risk.impactCritical",
};

const RISK_STATUS_KEY: Record<string, string> = {
  open: "mission.risk.statusOpen",
  monitoring: "mission.risk.statusMonitoring",
  materialized: "mission.risk.statusMaterialized",
  closed: "mission.risk.statusClosed",
};

const AGENT_KIND_KEY: Record<string, string> = {
  human: "mission.agent.kindHuman",
  automation: "mission.agent.kindAutomation",
  agent: "mission.agent.kindAgent",
  platform: "mission.agent.kindPlatform",
};

const AGENT_STATUS_KEY: Record<string, string> = {
  active: "mission.agent.statusActive",
  idle: "mission.agent.statusIdle",
  unavailable: "mission.agent.statusUnavailable",
};

/** Next-action severity → start-bar tone (border-s color utilities have no
 *  logical per-side variant; an inset start-anchored bar is direction-safe). */
const SEV_BAR: Record<"critical" | "high" | "medium" | "low", string> = {
  critical: "bg-destructive",
  high: "bg-warning",
  medium: "bg-primary",
  low: "bg-muted-foreground/40",
};

const TASK_ICON: Record<TaskStatus, { icon: LucideIcon; cls: string; key: string }> = {
  done: { icon: CheckCircle2, cls: "text-success", key: "mission.task.done" },
  "in-progress": { icon: CircleDashed, cls: "text-warning", key: "mission.task.inProgress" },
  blocked: { icon: XCircle, cls: "text-destructive", key: "mission.task.blocked" },
  "not-started": { icon: Circle, cls: "text-muted-foreground", key: "mission.task.notStarted" },
  unknown: { icon: HelpCircle, cls: "text-muted-foreground", key: "mission.task.unknown" },
  "n-a": { icon: Minus, cls: "text-muted-foreground/60", key: "mission.task.na" },
};

const EV_ICON: Record<"pass" | "fail" | "partial", { icon: LucideIcon; cls: string }> = {
  pass: { icon: CheckCircle2, cls: "text-success" },
  fail: { icon: XCircle, cls: "text-destructive" },
  partial: { icon: CircleAlert, cls: "text-warning" },
};

const GATE_ICON: Record<"pass" | "fail" | "unverified", { icon: LucideIcon; cls: string }> = {
  pass: { icon: CheckCircle2, cls: "text-success" },
  fail: { icon: XCircle, cls: "text-destructive" },
  unverified: { icon: CircleDashed, cls: "text-muted-foreground" },
};

/** StatusCounts → localized label, display order. */
const COUNT_KEYS: Array<{ k: keyof StatusCounts; key: string }> = [
  { k: "verified", key: "mission.status.verified" },
  { k: "implemented", key: "mission.status.implemented" },
  { k: "inProgress", key: "mission.status.inProgress" },
  { k: "blocked", key: "mission.status.blocked" },
  { k: "notStarted", key: "mission.status.notStarted" },
  { k: "unknown", key: "mission.status.unknown" },
  { k: "na", key: "mission.status.na" },
];

/** Overview tally chip tone per status (mirrors the milestone badge variants). */
const COUNT_VARIANT: Record<keyof StatusCounts, "success" | "default" | "warning" | "destructive" | "secondary" | "outline"> = {
  verified: "success",
  implemented: "default",
  inProgress: "warning",
  blocked: "destructive",
  notStarted: "secondary",
  unknown: "outline",
  na: "secondary",
};

/** Release-law condition row (D28): each condition shown individually. */
function ReleaseCheckRow({ ok, label }: { ok: boolean; label: string }) {
  const Icon = ok ? CheckCircle2 : XCircle;
  return (
    <div className={cn("flex items-center gap-2 text-xs", ok ? "text-success" : "text-destructive")}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">{label}</span>
      <span aria-hidden className="shrink-0 text-3xs">{ok ? "✓" : "✕"}</span>
    </div>
  );
}

// ───────────────────────── small building blocks ─────────────────────────

function StatusDot({ cls, label }: { cls: string; label: string }) {
  return (
    <>
      <span className={cn("size-2 shrink-0 rounded-full", cls)} aria-hidden />
      <span className="sr-only">{label}</span>
    </>
  );
}

function DetailList({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-2xs font-semibold text-muted-foreground">{label}</div>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

// ───────────────────────── section 3 — four dimensions ─────────────────────────

/**
 * Micro-trend sparkline (ISSUE-105, spec §14) — 0–100 series over the last
 * reconcile points. Pure SVG, no chart library (bundle law); hidden until
 * two points exist so a baseline never draws a fake flat line.
 */
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const w = 64;
  const h = 16;
  const step = w / (values.length - 1);
  const pts = values
    .map((v, i) => `${(i * step).toFixed(1)},${(h - (Math.max(0, Math.min(100, v)) / 100) * h).toFixed(1)}`)
    .join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-4 w-16 shrink-0 text-muted-foreground" aria-hidden preserveAspectRatio="none">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Signed delta vs the last recorded verification point; null = no baseline yet. */
function DeltaChip({ delta }: { delta: number | null }) {
  const { t, lang } = useI18n();
  if (delta === null || delta === 0) return null;
  const n = new Intl.NumberFormat(lang === "ar" ? "ar-SA-u-nu-latn" : "en-US").format(Math.abs(delta));
  const tone = delta > 0 ? "text-success" : "text-destructive";
  const sign = delta > 0 ? "+" : "\u2212";
  return (
    <span className={cn("shrink-0 text-3xs font-semibold tabular-nums", tone)}>
      {sign}{n}
      <span className="sr-only"> {t("mission.trend.sinceLast")}</span>
    </span>
  );
}

function DimensionRow({
  label,
  score,
  chip,
}: {
  label: string;
  score: MissionSnapshot["summary"]["delivery"];
  chip?: React.ReactNode;
}) {
  const { t, lang } = useI18n();
  const pct = new Intl.NumberFormat(lang === "ar" ? "ar-SA-u-nu-latn" : "en-US").format(score.percent);
  return (
    <div>
      {/* h-5 chip row — every dimension line reserves the same chip height
          (badge h-5 vs sparkline h-4 made the four rows uneven, QA S2 6c). */}
      <div className="flex h-5 items-center justify-between gap-2 text-xs">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="shrink-0 font-medium">{label}</span>
          {chip}
          <span className="truncate text-muted-foreground">{t(score.labelKey)}</span>
        </span>
        <span className="shrink-0 tabular-nums text-muted-foreground">{pct}%</span>
      </div>
      <Progress value={score.percent} aria-label={label} className="mt-1.5 h-1.5 bg-muted" />
    </div>
  );
}

// ───────────────────────── section 4 — blockers ─────────────────────────

function BlockerRow({ b }: { b: MissionSnapshot["blockers"][number] }) {
  const { t, lang } = useI18n();
  return (
    <AccordionItem value={b.id}>
      <AccordionTrigger className="items-start gap-2 py-2.5 text-start hover:no-underline">
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-center gap-2">
            <StatusDot cls={CRIT_DOT[b.criticality]} label={t(CRIT_KEY[b.criticality])} />
            <span dir="auto" className="truncate text-sm font-medium">{b.title}</span>
          </span>
          <span dir="auto" className="truncate ps-4 text-xs text-muted-foreground">{b.impact}</span>
        </span>
      </AccordionTrigger>
      <AccordionContent className="flex flex-col gap-2.5 ps-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline" className="text-3xs">
            {t("mission.blocker.owner")}: {t(`mission.blocker.owner${b.owner.charAt(0).toUpperCase()}${b.owner.slice(1)}`)}
          </Badge>
          {b.blocksProduction ? (
            <Badge variant="destructive" className="text-3xs">{t("mission.blocker.blocksProduction")}</Badge>
          ) : null}
          {b.issue ? <Badge variant="outline" className="font-mono text-3xs">{b.issue}</Badge> : null}
        </div>
        <div className="rounded-lg bg-muted/50 p-2.5">
          <div className="text-xs font-medium">{t("mission.blocker.resolution")}</div>
          <p dir="auto" className="mt-1 text-xs leading-relaxed text-muted-foreground">{b.resolution}</p>
        </div>
        {b.history.length > 0 ? (
          <DetailList label={t("mission.blocker.history")}>
            <ul className="flex flex-col gap-1">
              {b.history.map((h, i) => (
                <li key={i} className="flex flex-wrap items-center gap-x-2 text-2xs text-muted-foreground">
                  <span className="shrink-0 tabular-nums">{fmtRelative(h.at, lang)}</span>
                  <span>
                    {t(`mission.blockerStatus.${h.from}`)} → {t(`mission.blockerStatus.${h.to}`)}
                  </span>
                  {h.by ? <span dir="auto" className="truncate">{h.by}</span> : null}
                </li>
              ))}
            </ul>
          </DetailList>
        ) : null}
      </AccordionContent>
    </AccordionItem>
  );
}

// ───────────────────────── section 4b — risks (ISSUE-105) ─────────────────────

function RiskRow({ r }: { r: MissionSnapshot["risks"][number] }) {
  const { t, lang } = useI18n();
  return (
    <AccordionItem value={r.id}>
      <AccordionTrigger className="items-start gap-2 py-2.5 text-start hover:no-underline">
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-center gap-2">
            <StatusDot cls={RISK_IMPACT_DOT[r.impact]} label={t(RISK_IMPACT_KEY[r.impact] ?? r.impact)} />
            <span dir="auto" className="truncate text-sm font-medium">{r.title}</span>
          </span>
          <span className="flex flex-wrap items-center gap-1.5 ps-4">
            <Badge variant={RISK_STATUS_VARIANT[r.status] ?? "outline"} className="text-3xs">
              {t(RISK_STATUS_KEY[r.status] ?? r.status)}
            </Badge>
            <span className="text-3xs text-muted-foreground">{t(RISK_CAT_KEY[r.category] ?? r.category)}</span>
          </span>
        </span>
      </AccordionTrigger>
      <AccordionContent className="flex flex-col gap-2.5 ps-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline" className="text-3xs">
            {t("mission.risk.probability")}: {t(RISK_PROB_KEY[r.probability] ?? r.probability)}
          </Badge>
          <Badge variant="outline" className="text-3xs">
            {t("mission.risk.impact")}: {t(RISK_IMPACT_KEY[r.impact] ?? r.impact)}
          </Badge>
          {r.productionExposure ? (
            <Badge variant="destructive" className="text-3xs">{t("mission.risk.exposure")}</Badge>
          ) : null}
          {r.issue ? <Badge variant="outline" className="font-mono text-3xs">{r.issue}</Badge> : null}
        </div>
        <div className="rounded-lg bg-muted/50 p-2.5">
          <div className="text-xs font-medium">{t("mission.risk.mitigation")}</div>
          <p dir="auto" className="mt-1 text-xs leading-relaxed text-muted-foreground">{r.mitigation}</p>
        </div>
        {r.history.length > 0 ? (
          <DetailList label={t("mission.blocker.history")}>
            <ul className="flex flex-col gap-1">
              {r.history.map((h, i) => (
                <li key={i} className="flex flex-wrap items-center gap-x-2 text-2xs text-muted-foreground">
                  <span className="shrink-0 tabular-nums">{fmtRelative(h.at, lang)}</span>
                  <span>
                    {t(RISK_STATUS_KEY[h.from] ?? h.from)} → {t(RISK_STATUS_KEY[h.to] ?? h.to)}
                  </span>
                  {h.by ? <span dir="auto" className="truncate">{h.by}</span> : null}
                </li>
              ))}
            </ul>
          </DetailList>
        ) : null}
      </AccordionContent>
    </AccordionItem>
  );
}

// ───────────────────────── section 5 — gates ─────────────────────────

// Canonical data titles are English (mission/state.json); display names are
// localized by id with a graceful fallback to the raw title for unknown ids
// (added areas render immediately, translation catches up).
function useDataTitle(id: string, fallback: string): string {
  const { t } = useI18n();
  const key = id.startsWith("GATE-") ? `mission.gateName.${id}` : `mission.area.${id}`;
  const localized = t(key);
  return localized.startsWith("mission.") ? fallback : localized;
}

function GateRow({ gate }: { gate: MissionSnapshot["gates"][number] }) {
  const { t } = useI18n();
  const meta = GATE_ICON[gate.status];
  const Icon = meta.icon;
  const gateName = useDataTitle(gate.id, gate.name);
  const summary = (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <Icon className={cn("size-4 shrink-0", meta.cls)} aria-hidden />
      <span className="sr-only">{t(`mission.gate.${gate.status}`)}</span>
      <span className="min-w-0 flex-1 truncate text-start text-sm">{gateName}</span>
      {gate.mandatory ? <StatusDot cls="bg-foreground/70" label={t("mission.gate.mandatory")} /> : null}
      <span className="shrink-0 text-xs text-muted-foreground">{t(`mission.gate.${gate.status}`)}</span>
    </span>
  );
  // Notes are expandable when present; note-less gates stay static rows.
  if (!gate.notes) return summary;
  return (
    <AccordionItem value={gate.id} className="border-b-0">
      <AccordionTrigger className="py-2 hover:no-underline">{summary}</AccordionTrigger>
      <AccordionContent>
        <p dir="auto" className="text-xs leading-relaxed text-muted-foreground">{gate.notes}</p>
      </AccordionContent>
    </AccordionItem>
  );
}

// ───────────────────────── section 6 — roadmap ─────────────────────────

function MsStatusBadge({ status }: { status: MilestoneStatus }) {
  const { t } = useI18n();
  return (
    <Badge variant={MS_VARIANT[status]} className={cn("text-3xs", status === "n-a" && "opacity-60")}>
      {t(MS_KEY[status])}
    </Badge>
  );
}

function MilestoneDetail({ m }: { m: MilestoneView }) {
  const { t, lang } = useI18n();
  return (
    <div className="flex flex-col gap-3">
      {m.staleEvidenceIds.length > 0 ? (
        <div className="flex items-center gap-2 rounded-lg bg-warning/10 p-2.5 text-xs text-warning">
          <CircleAlert className="size-3.5 shrink-0" aria-hidden />
          <span>{t("mission.milestone.evidenceStale")}</span>
        </div>
      ) : null}

      {m.acceptanceCriteria.length > 0 ? (
        <DetailList label={t("mission.milestone.acceptanceCriteria")}>
          <ul className="flex list-disc flex-col gap-1 ps-4 text-xs leading-relaxed text-muted-foreground">
            {m.acceptanceCriteria.map((c, i) => <li key={i} dir="auto">{c}</li>)}
          </ul>
        </DetailList>
      ) : null}

      {m.tasks.length > 0 ? (
        <DetailList label={t("mission.milestone.tasks")}>
          <ul className="flex flex-col gap-1.5">
            {m.tasks.map((task) => {
              const meta = TASK_ICON[task.status];
              const Icon = meta.icon;
              return (
                <li key={task.id} className="flex items-start gap-2 text-xs">
                  <Icon className={cn("mt-0.5 size-3.5 shrink-0", meta.cls)} aria-hidden />
                  <span className="sr-only">{t(meta.key)}</span>
                  <span dir="auto" className="min-w-0 flex-1 leading-relaxed">{task.title}</span>
                  <span className="shrink-0 text-3xs text-muted-foreground">{t(meta.key)}</span>
                </li>
              );
            })}
          </ul>
        </DetailList>
      ) : null}

      {m.dependsOn.length > 0 ? (
        <DetailList label={t("mission.milestone.dependsOn")}>
          <div className="flex flex-wrap gap-1">
            {m.dependsOn.map((id) => (
              <span key={id} className="rounded bg-muted px-1.5 py-0.5 font-mono text-3xs text-muted-foreground">{id}</span>
            ))}
          </div>
        </DetailList>
      ) : null}

      <DetailList label={t("mission.milestone.evidence")}>
        {m.evidence.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("mission.milestone.noEvidence")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {m.evidence.map((ev) => {
              const meta = EV_ICON[ev.result];
              const Icon = meta.icon;
              return (
                <li key={ev.id} className="flex items-start gap-2 text-xs">
                  <Icon className={cn("mt-0.5 size-3.5 shrink-0", meta.cls)} aria-hidden />
                  <span className="sr-only">{t(EV_RESULT_KEY[ev.result] ?? ev.result)}</span>
                  <div className="min-w-0 flex-1">
                    <div dir="auto" className="leading-relaxed">{ev.what}</div>
                    <div className="mt-0.5 flex flex-wrap gap-x-2 text-3xs text-muted-foreground">
                      <span>{fmtRelative(ev.at, lang)}</span>
                      {ev.commit ? <span className="font-mono">{ev.commit.slice(0, 7)}</span> : null}
                      <span>{t(EV_ENV_KEY[ev.environment] ?? ev.environment)}</span>
                      {ev.ref ? <span className="truncate font-mono">{ev.ref}</span> : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </DetailList>

      {m.remainingWork.length > 0 ? (
        <DetailList label={t("mission.milestone.remainingWork")}>
          <ul className="flex list-disc flex-col gap-1 ps-4 text-xs leading-relaxed text-muted-foreground">
            {m.remainingWork.map((w, i) => <li key={i} dir="auto">{w}</li>)}
          </ul>
        </DetailList>
      ) : null}
    </div>
  );
}

function MilestoneRow({ m }: { m: MilestoneView }) {
  const { t, lang } = useI18n();
  const n = (v: number) => new Intl.NumberFormat(lang === "ar" ? "ar-SA-u-nu-latn" : "en-US").format(v);
  return (
    <AccordionItem value={m.id}>
      <AccordionTrigger className="items-start gap-2 py-2.5 text-start hover:no-underline">
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span dir="auto" className="line-clamp-2 text-start text-xs font-medium leading-relaxed">{m.objective}</span>
          <span className="flex flex-wrap items-center gap-1.5">
            <MsStatusBadge status={m.status} />
            {m.evidence.length > 0 ? (
              <Badge variant="outline" className="text-3xs">
                {t("mission.milestone.evidence")} {n(m.evidence.length)}
              </Badge>
            ) : null}
            {m.blockerIds.length > 0 ? (
              <Badge variant="destructive" className="text-3xs">
                {t("mission.section.blockers")} {n(m.blockerIds.length)}
              </Badge>
            ) : null}
            {m.issue ? <span className="font-mono text-3xs text-muted-foreground">{m.issue}</span> : null}
          </span>
        </span>
      </AccordionTrigger>
      <AccordionContent className="ps-1">
        <MilestoneDetail m={m} />
      </AccordionContent>
    </AccordionItem>
  );
}

function AreaRow({ area }: { area: MissionSnapshot["areas"][number] }) {
  const { t, lang } = useI18n();
  const n = (v: number) => new Intl.NumberFormat(lang === "ar" ? "ar-SA-u-nu-latn" : "en-US").format(v);
  const miniCounts = COUNT_KEYS.filter((c) => area.counts[c.k] > 0);
  return (
    <AccordionItem value={area.id} className={cn(!area.applies && "opacity-60")}>
      <AccordionTrigger className="items-start gap-2 py-3 text-start hover:no-underline">
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-sm font-medium">{useDataTitle(area.id, area.title)}</span>
            {!area.applies ? <Badge variant="secondary" className="shrink-0 text-3xs">{t("mission.status.na")}</Badge> : null}
          </span>
          {miniCounts.length > 0 ? (
            <span className="flex flex-wrap items-center gap-x-1.5 text-2xs text-muted-foreground">
              {miniCounts.map((c, i) => (
                <React.Fragment key={c.k}>
                  {i > 0 ? <span aria-hidden>·</span> : null}
                  <span>{t(c.key)} {n(area.counts[c.k])}</span>
                </React.Fragment>
              ))}
            </span>
          ) : null}
        </span>
      </AccordionTrigger>
      <AccordionContent className="flex flex-col gap-2">
        {!area.applies && area.rationale ? (
          <p dir="auto" className="text-xs leading-relaxed text-muted-foreground">{area.rationale}</p>
        ) : null}
        {area.milestones.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("mission.milestone.none")}</p>
        ) : (
          <Accordion type="single" collapsible>
            {area.milestones.map((m) => <MilestoneRow key={m.id} m={m} />)}
          </Accordion>
        )}
      </AccordionContent>
    </AccordionItem>
  );
}

// ───────────────────────── the panel ─────────────────────────

export function MissionPanel({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t, lang, dir } = useI18n();
  const n = (v: number) => new Intl.NumberFormat(lang === "ar" ? "ar-SA-u-nu-latn" : "en-US").format(v);

  const q = useQuery({
    queryKey: ["mission"],
    queryFn: getMissionSnapshot,
    staleTime: 60_000,
    retry: 1,
  });
  const snap = q.data;
  const tally = snap?.summary.blockers;

  // Non-applies areas render LAST and visually muted (task §6) — a stable
  // sort keeps the original order within each group.
  const orderedAreas = React.useMemo(
    () => (snap ? [...snap.areas].sort((a, b) => Number(b.applies) - Number(a.applies)) : []),
    [snap],
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        id="mission-panel-sheet"
        side={dir === "rtl" ? "left" : "right"}
        className="w-full gap-0 sm:max-w-md [&>button]:size-11 [&>button]:rounded-full"
      >
        <div className="flex h-full min-h-0 flex-col">
          <SheetHeader className="gap-1.5 border-b pe-14 px-4 pb-3 pt-4">
            <SheetTitle dir="auto" className="truncate text-base">{snap?.product.name ?? t("mission.title")}</SheetTitle>
            <SheetDescription className="flex items-center gap-2 text-xs">
              {snap ? (
                <>
                  <span
                    className={cn("size-2 shrink-0 rounded-full", STATUS_DOT_CLS[snap.statusLineKey])}
                    aria-hidden
                  />
                  <span>{t(`mission.statusLine.${snap.statusLineKey}`)}</span>
                </>
              ) : (
                <span>{t("mission.title")}</span>
              )}
            </SheetDescription>
            {snap ? (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span className="text-xs text-muted-foreground">
                  {t("mission.activity.updated", { time: fmtRelative(snap.product.updatedAt, lang) })}
                </span>
                {snap.product.commit ? (
                  <Badge variant="outline" className="max-w-32 truncate font-mono text-3xs">{snap.product.commit}</Badge>
                ) : null}
              </div>
            ) : null}
          </SheetHeader>

          <div className="scroll-slim min-h-0 flex-1 overflow-y-auto">
            {q.isPending ? (
              /* QA S2 (6c): mid-load was a bare spinner (read as a ghosted/
                 broken render) — now the column mirrors the first cards with
                 labeled skeletons (role=status + sr-only copy). */
              <div className="flex flex-col gap-4 p-4" role="status" aria-busy="true">
                <span className="sr-only">{t("mission.loading")}</span>
                {/* Overview card: title + status-chip row. */}
                <div aria-hidden className="flex flex-col gap-2.5 rounded-xl border bg-card p-4">
                  <Skeleton className="h-3.5 w-40" />
                  <div className="flex flex-wrap gap-1.5">
                    <Skeleton className="h-5 w-16 rounded-4xl" />
                    <Skeleton className="h-5 w-20 rounded-4xl" />
                    <Skeleton className="h-5 w-14 rounded-4xl" />
                  </div>
                </div>
                {/* Next-action card: kicker + title + why. */}
                <div aria-hidden className="flex flex-col gap-2 rounded-xl border bg-card p-4">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-full" />
                </div>
                {/* Dimensions card: label + four progress meters. */}
                <div aria-hidden className="flex flex-col gap-3 rounded-xl border bg-card p-4">
                  <Skeleton className="h-3.5 w-32" />
                  {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="h-1.5 w-full rounded-full" />
                  ))}
                </div>
              </div>
            ) : q.isError ? (
              <div className="p-4">
                <ErrRetry onRetry={() => void q.refetch()} />
              </div>
            ) : snap ? (
              <div className="flex flex-col gap-4 p-4">
                {/* 1 — Product overview: honest tally + evidence health + stamp
                    drift. Many numbers, NEVER merged into one percentage. */}
                <SectionCard title={t("mission.section.overview")}>
                  <div className="flex flex-col gap-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      {COUNT_KEYS.filter((c) => snap.summary.counts[c.k] > 0).map((c) => (
                        <Badge
                          key={c.k}
                          variant={COUNT_VARIANT[c.k]}
                          className={cn("text-3xs", c.k === "na" && "opacity-60")}
                        >
                          {t(c.key)} {n(snap.summary.counts[c.k])}
                        </Badge>
                      ))}
                    </div>
                    {snap.summary.evidence.stale > 0 || snap.summary.evidence.missing > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {snap.summary.evidence.stale > 0 ? (
                          <Badge variant="warning" className="text-3xs">
                            {t("mission.overview.staleEvidence")} {n(snap.summary.evidence.stale)}
                          </Badge>
                        ) : null}
                        {snap.summary.evidence.missing > 0 ? (
                          <Badge variant="outline" className="text-3xs">
                            {t("mission.overview.missingEvidence")} {n(snap.summary.evidence.missing)}
                          </Badge>
                        ) : null}
                      </div>
                    ) : null}
                    {snap.drift.behind ? (
                      <div className="flex items-start gap-2 rounded-lg bg-warning/10 p-2.5 text-xs text-warning">
                        <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                        {/* QA S2 (6a): command tokens are isolated dir="ltr"
                            inline-block nowrap elements — inline Latin inside
                            the RTL sentence wrapped across 3 lines in scrambled
                            bidi order. The dict carries only the prose; the
                            command + commit pair render as whole tokens. */}
                        <span className="min-w-0">
                          {t("mission.drift.behind")}{' '}
                          <code
                            dir="ltr"
                            className="inline-block whitespace-nowrap rounded bg-warning/15 px-1 py-0.5 font-mono text-3xs"
                          >
                            {t("mission.drift.cmd")}
                          </code>{' '}
                          <span dir="ltr" className="inline-block whitespace-nowrap font-mono text-3xs">
                            {snap.drift.stampCommit} → {snap.drift.headCommit}
                          </span>
                        </span>
                      </div>
                    ) : null}
                  </div>
                </SectionCard>

                {/* 2 — Next action: THE answer to "what happens next". */}
                {snap.nextAction ? (
                  <section aria-label={t("mission.section.nextAction")} className="relative overflow-hidden rounded-xl border bg-card p-4">
                    <span aria-hidden className={cn("absolute inset-y-0 start-0 w-1", SEV_BAR[snap.nextAction.severity])} />
                    <div className="flex flex-col gap-1.5 ps-2.5">
                      <div className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground rtl:tracking-normal">
                        {t("mission.section.nextAction")}
                      </div>
                      <p dir="auto" className="text-start text-sm font-semibold leading-snug">{snap.nextAction.title}</p>
                      <p dir="auto" className="text-start text-xs leading-relaxed text-muted-foreground">{snap.nextAction.why}</p>
                      {snap.nextAction.ref ? (
                        <span className="font-mono text-3xs text-muted-foreground">{snap.nextAction.ref}</span>
                      ) : null}
                    </div>
                  </section>
                ) : null}

                {/* 3 — Four dimensions (never merged into one) + per-dimension
                    micro-trend (ISSUE-105): sparkline over reconcile points,
                    signed delta vs the last recorded verification. */}
                <SectionCard title={t("mission.section.dimensions")}>
                  <div className="flex flex-col gap-3">
                    <DimensionRow
                      label={t("mission.section.delivery")}
                      score={snap.summary.delivery}
                      chip={
                        <>
                          <Sparkline values={snap.trend.points.map((p) => p.delivery)} />
                          <DeltaChip delta={snap.trend.delta?.delivery ?? null} />
                        </>
                      }
                    />
                    <DimensionRow
                      label={t("mission.section.verification")}
                      score={snap.summary.verification}
                      chip={
                        <>
                          <Sparkline values={snap.trend.points.map((p) => p.verification)} />
                          <DeltaChip delta={snap.trend.delta?.verification ?? null} />
                        </>
                      }
                    />
                    <DimensionRow
                      label={t("mission.section.readiness")}
                      score={snap.summary.readiness}
                      chip={
                        <>
                          {snap.readyForRelease ? (
                            <Badge variant="success" className="shrink-0 text-3xs">
                              {t("mission.section.readyForRelease")}
                            </Badge>
                          ) : null}
                          <Sparkline values={snap.trend.points.map((p) => p.readiness)} />
                          <DeltaChip delta={snap.trend.delta?.readiness ?? null} />
                        </>
                      }
                    />
                    <DimensionRow
                      label={t("mission.section.evidenceConfidence")}
                      score={snap.summary.evidenceConfidence}
                      chip={
                        <>
                          <Sparkline values={snap.trend.points.map((p) => p.evidenceConfidence)} />
                          <DeltaChip delta={snap.trend.delta?.evidenceConfidence ?? null} />
                        </>
                      }
                    />
                    {snap.trend.points.length === 1 ? (
                      <p className="text-3xs text-muted-foreground">{t("mission.trend.baseline")}</p>
                    ) : null}
                  </div>
                </SectionCard>

                {/* 4 — Blockers: count summary chips + ranked list. */}
                {tally && tally.total > 0 ? (
                  <SectionCard title={t("mission.section.blockers")}>
                    <div className="flex flex-col gap-3">
                      <div className="flex flex-wrap gap-1.5">
                        {tally.critical > 0 ? <Badge variant="destructive" className="text-3xs">{t("mission.blocker.criticalityCritical")} {n(tally.critical)}</Badge> : null}
                        {tally.high > 0 ? <Badge variant="warning" className="text-3xs">{t("mission.blocker.criticalityHigh")} {n(tally.high)}</Badge> : null}
                        {tally.medium > 0 ? <Badge variant="secondary" className="text-3xs">{t("mission.blocker.criticalityMedium")} {n(tally.medium)}</Badge> : null}
                        {tally.low > 0 ? <Badge variant="outline" className="text-3xs">{t("mission.blocker.criticalityLow")} {n(tally.low)}</Badge> : null}
                        {tally.blocksProduction > 0 ? (
                          <Badge variant="destructive" className="text-3xs">{t("mission.blocker.blocksProduction")} {n(tally.blocksProduction)}</Badge>
                        ) : null}
                      </div>
                      <Accordion type="single" collapsible>
                        {snap.blockers.map((b) => <BlockerRow key={b.id} b={b} />)}
                      </Accordion>
                    </div>
                  </SectionCard>
                ) : null}

                {/* 4b — Risks (ISSUE-105, spec §8): potential harm + mitigation,
                    ranked by probability × impact — separate from blockers. */}
                {snap.risks.length > 0 ? (
                  <SectionCard title={t("mission.section.risks")}>
                    <div className="flex flex-col gap-3">
                      <div className="flex flex-wrap gap-1.5">
                        {snap.riskSummary.materialized > 0 ? (
                          <Badge variant="destructive" className="text-3xs">{t("mission.risk.statusMaterialized")} {n(snap.riskSummary.materialized)}</Badge>
                        ) : null}
                        {snap.riskSummary.monitoring > 0 ? (
                          <Badge variant="warning" className="text-3xs">{t("mission.risk.statusMonitoring")} {n(snap.riskSummary.monitoring)}</Badge>
                        ) : null}
                        {snap.riskSummary.open > 0 ? (
                          <Badge variant="outline" className="text-3xs">{t("mission.risk.statusOpen")} {n(snap.riskSummary.open)}</Badge>
                        ) : null}
                        {snap.riskSummary.productionExposure > 0 ? (
                          <Badge variant="destructive" className="text-3xs">{t("mission.risk.exposure")} {n(snap.riskSummary.productionExposure)}</Badge>
                        ) : null}
                      </div>
                      <Accordion type="single" collapsible>
                        {snap.risks.map((r) => <RiskRow key={r.id} r={r} />)}
                      </Accordion>
                    </div>
                  </SectionCard>
                ) : null}

                {/* 5 — Production readiness (release law, D28): the three
                    conditions shown individually — gates, production blockers,
                    human approval. */}
                <SectionCard title={t("mission.section.readinessSection")}>
                  <div className="flex flex-col gap-2">
                    <ReleaseCheckRow ok={snap.releaseChecks.allGatesPass} label={t("mission.release.checkGates")} />
                    <ReleaseCheckRow ok={snap.releaseChecks.noOpenProductionBlockers} label={t("mission.release.checkBlockers")} />
                    <ReleaseCheckRow ok={snap.releaseChecks.releaseApproved} label={t("mission.release.checkApproval")} />
                    {snap.releaseApproval ? (
                      <p dir="auto" className="text-3xs text-muted-foreground">
                        {t("mission.release.approvedBy", { by: snap.releaseApproval.by, time: fmtRelative(snap.releaseApproval.at, lang) })}
                      </p>
                    ) : null}
                    {snap.gates.length === 0 ? (
                      <EmptyState compact icon={CircleDashed} title={t("mission.labels.noGates")} />
                    ) : (
                      <Accordion type="single" collapsible aria-label={t("mission.section.gates")}>
                        {snap.gates.map((g) => <GateRow key={g.id} gate={g} />)}
                      </Accordion>
                    )}
                  </div>
                </SectionCard>

                {/* 6 — Roadmap: applies areas first, n-a areas last + muted. */}
                <SectionCard title={t("mission.section.roadmap")}>
                  {orderedAreas.length === 0 ? (
                    <EmptyState compact icon={Inbox} title={t("mission.milestone.none")} />
                  ) : (
                    <Accordion type="single" collapsible>
                      {orderedAreas.map((a) => <AreaRow key={a.id} area={a} />)}
                    </Accordion>
                  )}
                </SectionCard>

                {/* 7b — Agent registry (ISSUE-105, spec §9): the accountable WHO —
                    humans, automations, platform. `unavailable` renders honestly. */}
                {snap.agents.length > 0 ? (
                  <SectionCard title={t("mission.section.agents")}>
                    <ul className="flex flex-col gap-2.5">
                      {snap.agents.map((a) => (
                        <li key={a.id} className="flex flex-col gap-1 rounded-lg bg-muted/40 p-2.5">
                          <div className="flex items-center gap-2">
                            <StatusDot cls={AGENT_DOT_CLS[a.status] ?? "bg-muted-foreground/40"} label={t(AGENT_STATUS_KEY[a.status] ?? a.status)} />
                            <span dir="auto" className="min-w-0 flex-1 truncate text-sm font-medium">{a.name}</span>
                            <Badge variant="outline" className="shrink-0 text-3xs">{t(AGENT_KIND_KEY[a.kind] ?? a.kind)}</Badge>
                          </div>
                          {a.capabilities.length > 0 ? (
                            <p dir="auto" className="text-2xs leading-relaxed text-muted-foreground">{a.capabilities.join(" · ")}</p>
                          ) : null}
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-3xs text-muted-foreground">
                            {a.assignments.length > 0 ? (
                              <span>
                                {t("mission.agent.assignments")}: <span className="font-mono">{a.assignments.join(", ")}</span>
                              </span>
                            ) : null}
                            <span>
                              {a.lastActiveAt
                                ? `${t("mission.agent.lastActive")}: ${fmtRelative(a.lastActiveAt, lang)}`
                                : t("mission.agent.noActivity")}
                            </span>
                            {a.ref ? <span className="truncate font-mono">{a.ref}</span> : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </SectionCard>
                ) : null}

                {/* 8 — Recent activity (latest 10). */}
                <SectionCard title={t("mission.section.activity")}>
                  {snap.history.length === 0 ? (
                    <p className="text-xs text-muted-foreground">{t("mission.activity.noActivity")}</p>
                  ) : (
                    <ol className="ms-1 flex flex-col gap-3 border-s-2 border-border">
                      {snap.history.slice(0, 10).map((h, i) => (
                        <li key={`${h.at}-${i}`} className="relative ps-4">
                          <span aria-hidden className="absolute start-[-5px] top-1.5 size-2 rounded-full bg-muted-foreground/40" />
                          <div className="flex items-baseline gap-2 text-xs">
                            <span className="shrink-0 tabular-nums text-muted-foreground">{fmtRelative(h.at, lang)}</span>
                            <span dir="auto" className="min-w-0 flex-1 leading-relaxed">{h.event}</span>
                          </div>
                          {h.ref ? <span className="mt-0.5 block truncate font-mono text-3xs text-muted-foreground">{h.ref}</span> : null}
                        </li>
                      ))}
                    </ol>
                  )}
                </SectionCard>
              </div>
            ) : null}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
