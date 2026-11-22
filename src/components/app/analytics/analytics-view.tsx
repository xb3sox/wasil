"use client";
// Analytics — Chatwoot-style customer-support dashboard on the efferd
// dashboard-3 grid (Task 1-d, Wave P23). Structure: period header → stats-10
// KPI row (value + delta chip + mini area sparkline, deltas from a REAL
// previous-period fetch of the same endpoint) → main 4-col grid
// (conversation volume, channel breakdown, CSAT responses, first-response
// time, outcomes, leads donut, recent conversations, workspace activity,
// trending topics) → operational deep dive (agents, staff, knowledge gaps,
// appointment funnel, journey, usage). Every card wires to the existing
// /api/analytics/overview payload (+ /api/conversations, /api/audit for the
// recent/activity lists) — no mock series; efferd cards without real data
// (team on-duty presence) are dropped.

import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  Area, CartesianGrid, Cell, ComposedChart, Label, Line, Pie, PieChart,
  PolarAngleAxis, RadialBar, RadialBarChart, XAxis, YAxis,
} from "recharts";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
// Subpath imports (PERF-6): the barrel pulls every date-fns locale into the
// analytics chunk; two locale subpaths keep it to the two actually used.
// date-fns v4 exports each locale as a NAMED export from the dashed subpath.
import { arSA } from "date-fns/locale/ar-SA";
import { enUS } from "date-fns/locale/en-US";
import type { DateRange } from "react-day-picker";
import {
  Activity, BookOpen, BookOpenCheck, BookX, Bot, CalendarDays, CheckCircle2, CreditCard, Database,
  Download, ExternalLink, FlaskConical, Inbox, Link2, LogIn, Mail, MessageCircle, MessageSquare,
  MessagesSquare, Settings2, ThumbsDown, ThumbsUp, Timer, UserPlus, Users,
  type LucideIcon,
} from "lucide-react";
import type { AnalyticsRange, AnalyticsOverview } from "@/lib/types";
import { buildChartConfig, perEntryConfig, chartToken } from "@/lib/chart-config";
import { riyadhDayKey } from "@/lib/tz";
import {
  api,
  downloadCsv,
  errorMessage,
} from "@/lib/api";
import { pluralAr, useI18n } from "@/lib/i18n";
import { useApp, can } from "@/lib/store";
import { fmtCost, fmtDate, fmtDateTime, fmtDayLabel, fmtDuration, fmtNumber, fmtRelative, percent } from "@/lib/format";
import { Avatar, EmptyState, ErrRetry, PageHeader, SectionCard, Spinner, STATUS_DOT, UsageMeter } from "@/components/shared/ui-bits";
import { KpiTile, DeltaChip, pctDelta, ppDelta } from "@/components/app/analytics/kpi-tile";
import { DataTable } from "@/components/shared/data-table";
import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/** Agent-performance row type (same shape the API ships) for the DataTable. */
type AgentPerf = AnalyticsOverview["agents"][number];

/** Staff-activity row type (ISSUE-123) for the team DataTable. */
type StaffPerf = NonNullable<AnalyticsOverview["staff"]>[number];
type GapRow = NonNullable<AnalyticsOverview["knowledgeGaps"]>["items"][number];

// Role badges reuse the settings dictionary's labels (single source).
const ROLE_LABEL: Record<string, string> = {
  OWNER: "st.roleOwner",
  ADMIN: "st.roleAdmin",
  AGENT_MANAGER: "st.roleAgentManager",
  SUPPORT_AGENT: "st.roleSupportAgent",
  VIEWER: "st.roleViewer",
};

const TICK = { fontSize: 11, fill: "var(--muted-foreground)" };

const RANGES: { key: Exclude<AnalyticsRange["key"], "custom">; labelKey: string }[] = [
  { key: "today", labelKey: "an.rangeToday" },
  { key: "7d", labelKey: "an.range7" },
  { key: "30d", labelKey: "an.range30" },
];

// Channel labels (analytics dictionary) — unknown future channels fall back
// to their raw code rather than a broken t() key.
const CHANNEL_LABEL: Record<string, string> = {
  WIDGET: "an.channelWidget",
  WHATSAPP: "an.channelWhatsapp",
  WHATSAPP_SIM: "an.channelWhatsappSim",
  EMAIL: "an.channelEmail",
  PLAYGROUND: "an.channelPlayground",
};
const CHANNEL_ICON: Record<string, LucideIcon> = {
  WIDGET: MessageSquare,
  WHATSAPP: MessageCircle,
  WHATSAPP_SIM: MessageCircle,
  EMAIL: Mail,
  PLAYGROUND: FlaskConical,
};

// Audit action family → icon (Lucide only; unknown families get Activity).
const AUDIT_ICON: Record<string, LucideIcon> = {
  agent: Bot,
  knowledge: BookOpen,
  conversation: MessagesSquare,
  lead: UserPlus,
  appointment: CalendarDays,
  channel: Link2,
  team: Users,
  org: Settings2,
  billing: CreditCard,
  data: Database,
  demo: FlaskConical,
  auth: LogIn,
};

/** Localized audit action label — same lookup law as the settings audit tab. */
function auditLabel(action: string, t: (k: string) => string): string {
  const label = t(`st.audit.${action}`);
  return label.startsWith("st.audit.") ? action : label;
}

/** Compact channel pill for the recent-conversations rows. */
function ChannelTag({ channel }: { channel: string }) {
  const { t } = useI18n();
  const Icon = CHANNEL_ICON[channel] ?? MessageSquare;
  const label = CHANNEL_LABEL[channel] ? t(CHANNEL_LABEL[channel]) : channel;
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted/60 px-1.5 py-0.5 text-xs text-muted-foreground"
      title={t("an.colChannel")}
    >
      <Icon className="size-3 shrink-0" aria-hidden />
      <span className="whitespace-nowrap">{label}</span>
    </span>
  );
}

/** One outcome stat under the resolution gauge. */
function OutcomeStat({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg bg-muted/40 p-3">
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">{label}</span>
      </span>
      <span className="text-lg font-bold leading-none tabular-nums">{value}</span>
    </div>
  );
}

export function AnalyticsView() {
  const { t, lang } = useI18n();
  const activeRole = useApp((s) => s.activeRole);
  // ISSUE-125: gap rows deep-link into the asking thread (inbox selection).
  const navigate = useApp((s) => s.navigate);
  // Demo-workspace honesty (final-audit fix): charts built from seeded demo
  // data carry a visible sample-data caption — KPIs must never read as a real
  // business's performance.
  const isDemoOrg = useApp((s) => s.activeOrg?.isDemo === true);
  const [range, setRange] = useState<AnalyticsRange>({ key: "7d" });
  const [customRange, setCustomRange] = useState<DateRange | undefined>(undefined);
  const [customOpen, setCustomOpen] = useState(false);

  // CSV export — fetch + blob so a failed download surfaces as an error toast
  // instead of navigating the dashboard away to the JSON error body.
  const [exporting, setExporting] = useState(false);
  const exportCsv = () => {
    setExporting(true);
    downloadCsv("/api/conversations/export", "conversations.csv")
      .catch((err: unknown) =>
        toast.error(t("common.error"), { description: errorMessage(err) }),
      )
      .finally(() => setExporting(false));
  };

  // Local-date helpers — toISOString() is UTC and would wrongly include/exclude
  // "today" for UTC+ timezones late in the evening.
  const isoDay = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const parseDay = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, (m ?? 1) - 1, d ?? 1);
  };

  const rangeKey = range.key === "custom" ? `custom:${range.from ?? ""}:${range.to ?? ""}` : range.key;

  const analytics = useQuery({
    queryKey: ["analytics", rangeKey],
    queryFn: () => api.analytics.overview(range),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  // ── Previous-period comparison (stats-10 delta chips) ─────────────────────
  // The SAME real endpoint, windowed to the period immediately before the
  // selected one (Riyadh day boundaries, mirroring route.ts range math).
  // A delta is suppressed — no chip — whenever its base is missing; never a
  // fake 0%. No placeholderData: while the window reloads the chips show a
  // skeleton instead of numbers computed against the wrong period.
  const prevRange = useMemo<AnalyticsRange | null>(() => {
    const DAY = 86_400_000;
    const key = (offsetDays: number) => riyadhDayKey(new Date(Date.now() - offsetDays * DAY));
    if (range.key === "today") return { key: "custom", from: key(1), to: key(1) };
    if (range.key === "7d") return { key: "custom", from: key(13), to: key(7) };
    if (range.key === "30d") return { key: "custom", from: key(59), to: key(30) };
    if (range.key === "custom" && range.from && range.to) {
      const from = parseDay(range.from);
      const to = parseDay(range.to);
      const len = Math.round((to.getTime() - from.getTime()) / DAY) + 1;
      if (!Number.isFinite(len) || len < 1) return null;
      return {
        key: "custom",
        from: isoDay(new Date(from.getTime() - len * DAY)),
        to: isoDay(new Date(from.getTime() - DAY)),
      };
    }
    return null;
  }, [range]);

  const prev = useQuery({
    queryKey: ["analytics", `prev:${prevRange?.from ?? ""}:${prevRange?.to ?? ""}`],
    queryFn: () => api.analytics.overview(prevRange!),
    enabled: !!prevRange,
    staleTime: 30_000,
  });

  const applyCustom = () => {
    if (!customRange?.from || !customRange?.to) {
      // Proper sentence copy — the label pair ("From date / To date") wasn't
      // an actionable message.
      toast.error(t("common.error"), { description: t("an.customRequired") });
      return;
    }
    // The range calendar can't produce from > to, so that check is gone.
    setRange({ key: "custom", from: isoDay(customRange.from), to: isoDay(customRange.to) });
    setCustomOpen(false);
  };

  const data = analytics.data;
  const totals = data?.totals;
  const csat = data?.csat;
  const topics = data?.topics ?? [];
  // Product journey funnel (ISSUE-110 phase 7) — lifetime step timestamps.
  const journey = data?.journey;
  const journeySteps = [
    { key: "signup", label: t("journey.stepSignup"), at: journey?.signupCompleted ?? null },
    { key: "source", label: t("journey.stepSource"), at: journey?.firstSourceAdded ?? null },
    { key: "grounded", label: t("journey.stepGrounded"), at: journey?.firstGroundedAnswer ?? null },
    { key: "publish", label: t("journey.stepPublish"), at: journey?.agentPublished ?? null },
    { key: "firstConv", label: t("journey.stepFirstConversation"), at: journey?.firstLiveConversation ?? null },
    { key: "upgrade", label: t("journey.stepUpgrade"), at: journey?.upgradeCompleted ?? null },
  ];
  const unanswered = data?.unanswered;
  const growthSeries = (data?.series ?? []).map((p) => ({
    day: p.day,
    conversations: p.conversations,
    leads: p.leads,
  }));
  // KPI sparkline series — the REAL per-day payloads reshaped for the tiny
  // AreaChart; rates/cost stay spark-free (no invented trends).
  const convSpark = (data?.series ?? []).map((p) => ({ v: p.conversations }));
  const msgSpark = (data?.series ?? []).map((p) => ({ v: p.messages }));
  // Channel breakdown donut — only channels that actually carried traffic in
  // range; per-entry fills from the shared token palette.
  const channelData = (data?.byChannel ?? [])
    .filter((c) => c.count > 0)
    .map((c, i) => ({
      key: c.channel,
      label: CHANNEL_LABEL[c.channel] ? t(CHANNEL_LABEL[c.channel]) : c.channel,
      count: c.count,
      fill: chartToken(i),
    }));
  const channelConfig = perEntryConfig(
    channelData.map(({ key, label, fill }) => ({ key, label, color: fill })),
  );
  // Leads-by-status donut — per-status fills from the shared token palette;
  // config keys stay status codes (stable CSS var names), labels resolve
  // localized through the config (tooltip + legend both read it).
  const leadStatusData = (data?.leadsByStatus ?? []).map((s, i) => ({
    key: s.status,
    label: t(`status.${s.status}`),
    count: s.count,
    fill: chartToken(i),
  }));
  const leadsDonutConfig = perEntryConfig(
    leadStatusData.map(({ key, label, fill }) => ({ key, label, color: fill })),
  );
  const totalLeads = leadStatusData.reduce((n, s) => n + s.count, 0);
  // Radial gauge — resolution rate (null-safe: empty ring + "—").
  const resolutionRate = totals?.resolutionRate ?? null;
  const radialConfig = {
    rate: { label: t("an.resolutionRate"), color: "var(--chart-2)" },
  } satisfies ChartConfig;
  const usage = data?.usage;
  // ISSUE-123 — analytics-truth additions (optional payload fields; every
  // consumer below is null-safe so a cached older response still renders).
  const responseTime = data?.responseTime;
  const grounded = data?.groundedAnswers;
  const apptFunnel = data?.appointmentsByStatus ?? [];
  const totalAppts = apptFunnel.reduce((n, s) => n + s.count, 0);
  const staffRows = data?.staff ?? [];
  const gaps = data?.knowledgeGaps;

  // shadcn chart config — labels follow the UI language, colors resolve via
  // ChartStyle-injected `--color-<key>` tokens; palettes come from the shared
  // chart-config tokens (ISSUE-101 B3).
  const volumeConfig = buildChartConfig([
    { key: "conversations", label: t("an.seriesConversations"), color: "var(--chart-1)" },
    { key: "leads", label: t("an.seriesLeads"), color: "var(--chart-3)" },
  ]);
  // Tooltip direction follows the UI language (was hardcoded RTL originally).
  const tipDir = { direction: (lang === "ar" ? "rtl" : "ltr") as "rtl" | "ltr" };

  // Recent conversations (SUPPORT_AGENT+; same shared cache key as the
  // overview's list) and the workspace activity feed (ADMIN-only endpoint —
  // the query stays disabled below that so it never 403s).
  const showRecent = can(activeRole, "SUPPORT_AGENT");
  const isAdmin = can(activeRole, "ADMIN");
  const recent = useQuery({
    queryKey: ["conversations-recent"],
    queryFn: () => api.conversations.list(),
    select: (rows) => rows.slice(0, 5),
    enabled: showRecent,
  });
  const activity = useQuery({
    queryKey: ["audit", "recent"],
    queryFn: () => api.audit.list(6),
    enabled: isAdmin,
  });

  // Delta math — honest-null laws: relative % needs a non-zero base,
  // percentage points need both sides present.
  const prevData = prev.data;
  const deltaLoading = prev.isPending;
  const vsLabel = range.key === "today" ? t("an.vsYesterday") : t("an.vsPrev");
  const prevTotals = prevData?.totals;
  const convDelta = pctDelta(totals?.conversations, prevTotals?.conversations);
  const msgDelta = pctDelta(totals?.messages, prevTotals?.messages);
  const csatScore = csat && csat.total > 0 ? csat.scorePct : null;
  const prevCsatScore = prevData?.csat && prevData.csat.total > 0 ? prevData.csat.scorePct : null;
  const csatDelta = ppDelta(csatScore, prevCsatScore);
  const frtAvg = responseTime && responseTime.measured > 0 ? responseTime.avgSeconds : null;
  const prevFrtAvg = prevData?.responseTime && prevData.responseTime.measured > 0 ? prevData.responseTime.avgSeconds : null;
  const frtDelta = pctDelta(frtAvg, prevFrtAvg);
  // FRT comparison bars — avg + median from the real aggregate (no per-day
  // series exists for reply latency, so the efferd per-day line chart is
  // re-authored as an avg-vs-median readout).
  const frtRows = [
    { key: "avg", label: t("an.frtAvg"), seconds: responseTime?.avgSeconds ?? null, color: "var(--chart-2)" },
    { key: "median", label: t("an.frtMedian"), seconds: responseTime?.medianSeconds ?? null, color: "var(--chart-3)" },
  ];
  const frtMax = Math.max(frtRows[0]?.seconds ?? 0, frtRows[1]?.seconds ?? 0, 1);

  const firstLoad = analytics.isLoading && !data;

  // Agent-performance columns (ISSUE-101 B3b DataTable contract): numeric
  // columns are sortable + end-aligned via column meta; the coverage bar
  // keeps its Progress cell. Same columns/labels as the previous kit Table.
  const agentColumns = useMemo<ColumnDef<AgentPerf, unknown>[]>(
    () => [
      {
        accessorKey: "name",
        id: "agent",
        meta: { label: t("an.colAgent") },
        header: () => t("an.colAgent"),
        cell: ({ row }) => (
          <span className="font-medium" dir="auto">{row.original.name}</span>
        ),
      },
      {
        accessorKey: "conversations",
        meta: { label: t("an.colConversations"), th: "text-end", td: "text-end tabular-nums" },
        header: () => t("an.colConversations"),
        cell: ({ getValue }) => fmtNumber(Number(getValue()), lang),
      },
      {
        accessorKey: "messages",
        meta: { label: t("an.colMessages"), th: "text-end", td: "text-end tabular-nums" },
        header: () => t("an.colMessages"),
        cell: ({ getValue }) => fmtNumber(Number(getValue()), lang),
      },
      {
        accessorKey: "escalationRate",
        meta: { label: t("an.colEscalation"), th: "text-end", td: "text-end tabular-nums" },
        header: () => t("an.colEscalation"),
        cell: ({ getValue }) => percent(Number(getValue())),
      },
      {
        accessorKey: "leadRate",
        meta: { label: t("an.colLeadRate"), th: "text-end", td: "text-end tabular-nums" },
        header: () => t("an.colLeadRate"),
        cell: ({ getValue }) => percent(Number(getValue())),
      },
      {
        id: "coverage",
        accessorFn: (a) => a.coverage,
        meta: { label: t("an.colCoverage"), th: "text-end", td: "text-end" },
        header: () => t("an.colCoverage"),
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-2">
            <Progress value={Math.min(100, row.original.coverage * 100)} className="h-1.5 w-16" aria-label={t("an.colCoverage")} />
            <span className="w-10 text-end text-xs tabular-nums text-muted-foreground">{percent(row.original.coverage)}</span>
          </div>
        ),
      },
    ],
    [t, lang],
  );

  // Staff-activity columns (ISSUE-123) — same DataTable contract as the
  // agents table: sortable end-aligned numerics, dir=auto names, role badge.
  const staffColumns = useMemo<ColumnDef<StaffPerf, unknown>[]>(
    () => [
      {
        accessorKey: "name",
        id: "member",
        meta: { label: t("an.colMember") },
        header: () => t("an.colMember"),
        cell: ({ row }) => (
          <span className="font-medium" dir="auto">{row.original.name}</span>
        ),
      },
      {
        accessorKey: "role",
        meta: { label: t("an.colRole") },
        header: () => t("an.colRole"),
        enableSorting: false,
        cell: ({ row }) => (
          <Badge variant="outline" className="text-xs">{t(ROLE_LABEL[row.original.role] ?? "st.roleViewer")}</Badge>
        ),
      },
      {
        accessorKey: "replies",
        meta: { label: t("an.colReplies"), th: "text-end", td: "text-end tabular-nums" },
        header: () => t("an.colReplies"),
        cell: ({ getValue }) => fmtNumber(Number(getValue()), lang),
      },
      {
        accessorKey: "conversations",
        meta: { label: t("an.colStaffConvs"), th: "text-end", td: "text-end tabular-nums" },
        header: () => t("an.colStaffConvs"),
        cell: ({ getValue }) => fmtNumber(Number(getValue()), lang),
      },
      {
        accessorKey: "assignedOpen",
        meta: { label: t("an.colAssignedOpen"), th: "text-end", td: "text-end tabular-nums" },
        header: () => t("an.colAssignedOpen"),
        cell: ({ getValue }) => fmtNumber(Number(getValue()), lang),
      },
    ],
    [t, lang],
  );

  // Knowledge-gap columns (ISSUE-125) — same DataTable contract: sortable
  // end-aligned numerics; the question is dir=auto (visitor script) with a
  // truncating cell + title fallback; last-asked renders Gregorian (repo
  // date law); the row action deep-links into the asking inbox thread.
  const gapColumns = useMemo<ColumnDef<GapRow, unknown>[]>(
    () => [
      {
        accessorKey: "question",
        id: "question",
        meta: { label: t("an.colQuestion") },
        header: () => t("an.colQuestion"),
        cell: ({ row }) => (
          <span className="block max-w-[220px] truncate font-medium sm:max-w-[380px]" dir="auto" title={row.original.question}>
            {row.original.question}
          </span>
        ),
      },
      {
        accessorKey: "count",
        meta: { label: t("an.colGapCount"), th: "text-end", td: "text-end tabular-nums" },
        header: () => t("an.colGapCount"),
        cell: ({ getValue }) => fmtNumber(Number(getValue()), lang),
      },
      {
        accessorKey: "escalated",
        meta: { label: t("an.colGapEscalated"), th: "text-end", td: "text-end tabular-nums" },
        header: () => t("an.colGapEscalated"),
        cell: ({ getValue }) => fmtNumber(Number(getValue()), lang),
      },
      {
        accessorKey: "ungrounded",
        meta: { label: t("an.colGapUngrounded"), th: "text-end", td: "text-end tabular-nums" },
        header: () => t("an.colGapUngrounded"),
        cell: ({ getValue }) => fmtNumber(Number(getValue()), lang),
      },
      {
        accessorKey: "lastAskedAt",
        id: "lastAsked",
        meta: { label: t("an.colLastAsked"), th: "text-end", td: "text-end whitespace-nowrap" },
        header: () => t("an.colLastAsked"),
        cell: ({ getValue }) => fmtDateTime(String(getValue()), lang),
      },
      {
        id: "open",
        meta: { label: t("an.gapsOpen") },
        header: () => <span className="sr-only">{t("an.gapsOpen")}</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            variant="ghost"
            size="icon"
            className="size-9"
            aria-label={t("an.gapsOpen")}
            onClick={() => navigate("inbox", { conversationId: row.original.conversationId })}
          >
            <ExternalLink aria-hidden />
          </Button>
        ),
      },
    ],
    [t, lang, navigate],
  );

  return (
    <div className="flex flex-col gap-6" data-view="analytics">
      {/* Header + range chips */}
      <PageHeader
        title={t("an.title")}
        subtitle={t("an.subtitle")}
        actions={
          <>
            {/* Bulk conversation export is a manager+ capability (server
                enforces AGENT_MANAGER) — hidden, not 403, for lesser roles. */}
            {can(activeRole, "AGENT_MANAGER") ? (
              <Button
                size="sm"
                variant="outline"
                className="min-h-11 px-3.5 sm:min-h-8"
                onClick={exportCsv}
                disabled={exporting}
                title={t("exports.exportHint")}
              >
                {exporting ? <Spinner className="size-4" /> : <Download aria-hidden />}
                {t("exports.exportCsv")}
              </Button>
            ) : null}
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border bg-card p-1.5">
              {RANGES.map((r) => (
                <Button
                  key={r.key}
                  size="sm"
                  variant={range.key === r.key ? "default" : "ghost"}
                  className="min-h-11 px-3 text-xs sm:min-h-8"
                  onClick={() => setRange({ key: r.key })}
                >
                  {t(r.labelKey)}
                </Button>
              ))}
              <Popover
                open={customOpen}
                onOpenChange={(o) => {
                  // Re-seed the calendar from the active range so edits resume
                  // where the last applied range left off.
                  if (o && range.key === "custom" && range.from && range.to) {
                    setCustomRange({ from: parseDay(range.from), to: parseDay(range.to) });
                  }
                  setCustomOpen(o);
                }}
              >
                <PopoverTrigger asChild>
                  <Button
                    size="sm"
                    variant={range.key === "custom" ? "default" : "ghost"}
                    className="min-h-11 px-3 text-xs sm:min-h-8"
                  >
                    {range.key === "custom" && range.from && range.to ? (
                      <span dir="ltr">{range.from} → {range.to}</span>
                    ) : (
                      t("an.custom")
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-auto p-0">
                  <Calendar
                    mode="range"
                    dir={lang === "ar" ? "rtl" : "ltr"}
                    locale={lang === "ar" ? arSA : enUS}
                    disabled={{ after: new Date() }}
                    selected={customRange}
                    onSelect={setCustomRange}
                    numberOfMonths={1}
                  />
                  <div className="border-t p-2">
                    <Button className="w-full" size="sm" onClick={applyCustom}>{t("an.apply")}</Button>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </>
        }
      />

      {/* Demo-data caption — one quiet line under the header (see isDemoOrg). */}
      {isDemoOrg && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <FlaskConical className="size-3.5 shrink-0" aria-hidden />
          {t("toast.demoLoaded")}
        </p>
      )}

      {/* Full-query failure — never show the "all zeros / nothing here" state,
          which would actively mislead the user into thinking the account is empty. */}
      {analytics.isError && !data ? (
        <ErrRetry onRetry={() => void analytics.refetch()} errorMessage={errorMessage(analytics.error)} />
      ) : (
      <>
      {/* KPI row — stats-10 pattern (Task 1-d): value + delta chip vs the REAL
          previous period + inline mini area sparkline from the per-day series.
          CSAT / FRT carry no daily series, so they stay spark-free. 4-across →
          2 → 1. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiTile
          label={t("an.kpiConversations")}
          value={fmtNumber(totals?.conversations ?? 0, lang)}
          icon={MessageSquare}
          loading={firstLoad}
          spark={{ label: t("an.seriesConversations"), color: "var(--chart-1)", data: convSpark }}
          delta={convDelta == null ? null : { value: convDelta, format: "pct", goodDirection: "up", label: vsLabel }}
          deltaLoading={deltaLoading}
        />
        <KpiTile
          label={t("an.kpiMessages")}
          value={fmtNumber(totals?.messages ?? 0, lang)}
          icon={MessagesSquare}
          loading={firstLoad}
          spark={{ label: t("an.seriesMessages"), color: "var(--chart-2)", data: msgSpark }}
          delta={msgDelta == null ? null : { value: msgDelta, format: "pct", goodDirection: "up", label: vsLabel }}
          deltaLoading={deltaLoading}
        />
        <KpiTile
          label={t("csat.title")}
          value={csatScore == null ? "—" : `${fmtNumber(Math.round(csatScore), lang)}%`}
          icon={ThumbsUp}
          loading={firstLoad}
          delta={csatDelta == null ? null : { value: csatDelta, format: "pp", goodDirection: "up", label: vsLabel }}
          deltaLoading={deltaLoading}
        />
        {/* ISSUE-123 — FRT: first visitor message → first reply after it.
            "—" (never a fake 0s) when no conversation in range got a reply. */}
        <KpiTile
          label={t("an.kpiFrt")}
          value={frtAvg == null ? "—" : fmtDuration(frtAvg ?? 0, lang)}
          hint={
            responseTime && responseTime.measured > 0
              ? pluralAr(responseTime.measured, {
                  one: t("an.frtMeasuredOne"),
                  few: t("an.frtMeasuredFew", { n: fmtNumber(responseTime.measured, lang) }),
                  many: t("an.frtMeasuredMany", { n: fmtNumber(responseTime.measured, lang) }),
                })
              : t("an.frtNone")
          }
          icon={Timer}
          loading={firstLoad}
          delta={frtDelta == null ? null : { value: frtDelta, format: "pct", goodDirection: "down", label: vsLabel }}
          deltaLoading={deltaLoading}
        />
      </div>

      {/* Main grid — dashboard-3 layout (4 cols → 2 → 1). */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Conversation volume (large) — conversations area + leads line, both
            REAL per-day series; growth delta chip rides the card header. */}
        <SectionCard
          title={t("an.chartGrowth")}
          subtitle={t("an.volumeSub")}
          className="sm:col-span-2 lg:col-span-3"
          actions={
            <DeltaChip
              delta={convDelta == null ? null : { value: convDelta, format: "pct", goodDirection: "up", label: vsLabel }}
              loading={deltaLoading}
            />
          }
        >
          {firstLoad ? (
            <Skeleton className="h-[260px] w-full rounded-lg" />
          ) : analytics.isError ? (
            // DS-03 rule: query-level failure renders the shared ErrRetry.
            <ErrRetry onRetry={() => analytics.refetch()} errorMessage={errorMessage(analytics.error)} />
          ) : (
            <div dir="ltr">
              <ChartContainer config={volumeConfig} className="h-[260px] w-full">
                <ComposedChart data={growthSeries} margin={{ top: 8, bottom: 0, left: 0, right: 8 }}>
                  <defs>
                    <linearGradient id="anVolGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--color-conversations)" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="var(--color-conversations)" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="day"
                    tick={TICK}
                    tickFormatter={(d: string) => fmtDayLabel(d, lang)}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={24}
                  />
                  <YAxis tick={TICK} tickLine={false} axisLine={false} allowDecimals={false} width={34} />
                  <ChartTooltip
                    wrapperStyle={tipDir}
                    cursor={{ stroke: "var(--border)" }}
                    content={<ChartTooltipContent labelFormatter={(d) => fmtDayLabel(String(d), lang)} />}
                  />
                  <Area type="monotone" dataKey="conversations" stroke="var(--color-conversations)" strokeWidth={2} fill="url(#anVolGrad)" dot={false} />
                  <Line type="monotone" dataKey="leads" stroke="var(--color-leads)" strokeWidth={2} strokeDasharray="6 4" dot={false} />
                </ComposedChart>
              </ChartContainer>
            </div>
          )}
        </SectionCard>

        {/* Channel breakdown — donut over the real byChannel split. */}
        <SectionCard title={t("ov.chartChannels")}>
          {firstLoad ? (
            <div className="flex flex-col gap-3" aria-hidden>
              <Skeleton className="mx-auto h-[190px] w-[190px] rounded-full" />
              <Skeleton className="mx-auto h-4 w-2/3" />
            </div>
          ) : channelData.length === 0 ? (
            <EmptyState compact title={t("an.channelEmpty")} />
          ) : (
            <>
              <div dir="ltr">
                <ChartContainer config={channelConfig} className="aspect-auto h-[190px] w-full">
                  <PieChart>
                    <Pie data={channelData} dataKey="count" nameKey="key" innerRadius={55} outerRadius={82} paddingAngle={3} strokeWidth={0} cornerRadius={6}>
                      {channelData.map((d) => (
                        <Cell key={d.key} fill={d.fill} role="img" aria-label={d.label} />
                      ))}
                    </Pie>
                    <ChartTooltip cursor={false} wrapperStyle={tipDir} content={<ChartTooltipContent hideLabel />} />
                  </PieChart>
                </ChartContainer>
              </div>
              {/* Legend mirrors the kit legend item anatomy — dot + label +
                  tabular value, same tokens/muted styling. */}
              <ul className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                {channelData.map((d) => (
                  <li key={d.key} className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-[2px]" style={{ background: d.fill }} aria-hidden />
                    {d.label}
                    <span className="tabular-nums text-foreground">{fmtNumber(d.count, lang)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </SectionCard>

        {/* CSAT responses — the efferd per-day stacked chart re-authored onto
            what the API actually ships (aggregate up/down counts): score
            readout + thumbs tallies + a two-segment satisfaction split. */}
        <SectionCard title={t("csat.title")} className="lg:col-span-2">
          {firstLoad ? (
            <Skeleton className="h-[160px] w-full rounded-lg" />
          ) : csat && csat.total > 0 ? (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="text-3xl font-bold leading-none text-primary tabular-nums">
                    {csat.scorePct != null ? `${fmtNumber(Math.round(csat.scorePct), lang)}%` : "—"}
                  </div>
                  <p className="mt-1.5 text-sm text-muted-foreground">
                    {t("csat.score", { pct: fmtNumber(csat.scorePct != null ? Math.round(csat.scorePct) : 0, lang) })}
                    {" · "}
                    {pluralAr(csat.total, {
                      one: t("csat.rated", { n: fmtNumber(csat.total, lang) }),
                      few: t("csat.ratedFew", { n: fmtNumber(csat.total, lang) }),
                      many: t("csat.rated", { n: fmtNumber(csat.total, lang) }),
                    })}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-sm font-medium">
                  <span className="flex items-center gap-1.5 text-success">
                    <ThumbsUp className="size-4" aria-hidden />
                    {fmtNumber(csat.up, lang)}
                  </span>
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <ThumbsDown className="size-4" aria-hidden />
                    {fmtNumber(csat.down, lang)}
                  </span>
                </div>
              </div>
              {/* Satisfaction split — helpful vs unhelpful replies. */}
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                <span className="h-full bg-success" style={{ width: `${(csat.up / Math.max(1, csat.total)) * 100}%` }} />
                <span className="h-full bg-destructive" style={{ width: `${(csat.down / Math.max(1, csat.total)) * 100}%` }} />
              </div>
            </div>
          ) : (
            <EmptyState compact title={t("csat.noRatings")} />
          )}
        </SectionCard>

        {/* First-response time — avg vs median from the real aggregate (the
            API has no per-day latency series, so the efferd per-day line is
            re-authored as a comparison readout; lower is better). */}
        <SectionCard
          title={t("an.kpiFrt")}
          subtitle={t("an.frtSub")}
          className="lg:col-span-2"
          actions={
            <DeltaChip
              delta={frtDelta == null ? null : { value: frtDelta, format: "pct", goodDirection: "down", label: vsLabel }}
              loading={deltaLoading}
            />
          }
        >
          {firstLoad ? (
            <Skeleton className="h-[140px] w-full rounded-lg" />
          ) : frtAvg == null ? (
            <EmptyState compact icon={Timer} title={t("an.frtNone")} />
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2.5">
                {frtRows.map((r) => (
                  <div key={r.key} className="flex items-center gap-3">
                    <span className="w-14 shrink-0 text-xs text-muted-foreground">{r.label}</span>
                    <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                      <span
                        className="block h-full rounded-full"
                        style={{ width: `${((r.seconds ?? 0) / frtMax) * 100}%`, background: r.color }}
                      />
                    </span>
                    <span className="w-20 shrink-0 text-end text-xs font-medium tabular-nums">
                      {r.seconds == null ? "—" : fmtDuration(r.seconds, lang)}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {responseTime && responseTime.measured > 0
                  ? pluralAr(responseTime.measured, {
                      one: t("an.frtMeasuredOne"),
                      few: t("an.frtMeasuredFew", { n: fmtNumber(responseTime.measured, lang) }),
                      many: t("an.frtMeasuredMany", { n: fmtNumber(responseTime.measured, lang) }),
                    })
                  : t("an.frtNone")}
              </p>
            </div>
          )}
        </SectionCard>

        {/* Conversation outcomes — the old KPI cards (resolved / AI-handled /
            handoffs / cited answers) + the resolution-rate radial gauge
            consolidated into one card. */}
        <SectionCard title={t("an.outcomesTitle")} className="lg:col-span-2">
          {firstLoad ? (
            <Skeleton className="h-[220px] w-full rounded-lg" />
          ) : (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              {/* Goal ring: the kit styles the RadialBar background track via
                  `[&_.recharts-radial-bar-background-sector]`. The centered
                  readout is null-safe ("—" when no conversations in range). */}
              <div dir="ltr" className="relative mx-auto w-full max-w-52 shrink-0">
                <ChartContainer config={radialConfig} className="aspect-auto h-[200px] w-full">
                  <RadialBarChart
                    data={[{ key: "rate", value: resolutionRate ?? 0 }]}
                    startAngle={90}
                    endAngle={-270}
                    innerRadius={64}
                    outerRadius={100}
                  >
                    <PolarAngleAxis type="number" domain={[0, 100]} tick={false} tickLine={false} axisLine={false} />
                    <RadialBar dataKey="value" fill="var(--color-rate)" background cornerRadius={999} strokeWidth={0} />
                  </RadialBarChart>
                </ChartContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-bold tabular-nums">
                    {resolutionRate == null ? "—" : `${fmtNumber(Math.round(resolutionRate), lang)}%`}
                  </span>
                  <span className="mt-0.5 text-xs text-muted-foreground">{t("an.resolutionRate")}</span>
                </div>
              </div>
              <div className="grid min-w-0 flex-1 grid-cols-2 gap-2.5">
                <OutcomeStat icon={CheckCircle2} label={t("an.kpiResolved")} value={fmtNumber(totals?.resolved ?? 0, lang)} />
                <OutcomeStat icon={Bot} label={t("an.kpiAiHandled")} value={fmtNumber(totals?.aiHandled ?? 0, lang)} />
                <OutcomeStat icon={Users} label={t("an.kpiEscalations")} value={fmtNumber(totals?.escalations ?? 0, lang)} />
                {/* Cited-answer rate: AI answers carrying ≥1 knowledge
                    citation. Same honest-null grammar as resolution rate. */}
                <OutcomeStat
                  icon={BookOpenCheck}
                  label={t("an.kpiGrounded")}
                  value={grounded && grounded.total > 0 ? `${fmtNumber(grounded.ratePct ?? 0, lang)}%` : "—"}
                />
              </div>
            </div>
          )}
        </SectionCard>

        {/* Leads by status — donut over the real leadsByStatus split. */}
        <SectionCard title={t("an.chartLeadsStatus")} className="lg:col-span-2">
          {firstLoad ? (
            <Skeleton className="h-[260px] w-full rounded-lg" />
          ) : leadStatusData.every((s) => s.count === 0) ? (
            <EmptyState compact title={t("an.noLeads")} />
          ) : (
            /* Donut (ISSUE-101 B3): PieChart inside the kit ChartContainer,
                per-status token fills, kit legend, total centered via the
                recharts Label pattern. Sector names ride the status-code key
                (stable CSS var names) — the localized label resolves through
                the chart config for tooltip + legend. */
            <div dir="ltr">
              <ChartContainer config={leadsDonutConfig} className="aspect-auto h-[260px] w-full">
                <PieChart>
                  <ChartTooltip cursor={false} wrapperStyle={tipDir} content={<ChartTooltipContent hideLabel />} />
                  <Pie data={leadStatusData} dataKey="count" nameKey="key" innerRadius={62} outerRadius={96} paddingAngle={3} strokeWidth={0} cornerRadius={6}>
                    {leadStatusData.map((s) => (
                      <Cell key={s.key} fill={s.fill} role="img" aria-label={s.label} />
                    ))}
                    <Label
                      content={({ viewBox }) => {
                        if (viewBox && "cx" in viewBox && "cy" in viewBox) {
                          return (
                            <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle">
                              <tspan x={viewBox.cx} y={viewBox.cy} className="fill-foreground text-2xl font-bold tabular-nums">
                                {fmtNumber(totalLeads, lang)}
                              </tspan>
                              <tspan x={viewBox.cx} y={(viewBox.cy || 0) + 22} className="fill-muted-foreground text-xs">
                                {t("an.count")}
                              </tspan>
                            </text>
                          );
                        }
                        return null;
                      }}
                    />
                  </Pie>
                  <ChartLegend content={<ChartLegendContent nameKey="key" />} className="flex-wrap gap-x-4 gap-y-1" />
                </PieChart>
              </ChartContainer>
            </div>
          )}
        </SectionCard>

        {/* Recent conversations — real rows (contact / channel / status /
           last activity) from the shared conversations cache. SUPPORT_AGENT+
           only (/api/conversations 403s below that). */}
        {showRecent ? (
          <SectionCard
            title={t("ov.recent")}
            className="sm:col-span-2"
            contentClassName="p-0"
            actions={
              <Button variant="ghost" size="sm" onClick={() => navigate("inbox")}>
                {t("ov.viewInbox")}
              </Button>
            }
          >
            {recent.isLoading ? (
              <div className="flex flex-col gap-3 p-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <Skeleton className="size-9 rounded-full" />
                    <Skeleton className="h-4 flex-1" />
                    <Skeleton className="h-3 w-14" />
                  </div>
                ))}
              </div>
            ) : recent.isError ? (
              <div className="p-4">
                <ErrRetry onRetry={() => recent.refetch()} errorMessage={errorMessage(recent.error)} />
              </div>
            ) : !recent.data?.length ? (
              <div className="p-4">
                <EmptyState compact icon={Inbox} title={t("ov.noConversations")} />
              </div>
            ) : (
              <ul className="divide-y">
                {recent.data.map((c) => (
                  <li key={c.id}>
                    <button
                      onClick={() => navigate("inbox", { conversationId: c.id })}
                      className="flex w-full items-center gap-3 px-4 py-3 text-start transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
                    >
                      <Avatar name={c.title || c.contactName || t("ov.visitor")} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium" dir="auto">{c.title || c.contactName || t("ov.visitor")}</span>
                        <span className="block truncate text-xs text-muted-foreground" dir="auto">{c.agentName}</span>
                      </span>
                      <ChannelTag channel={c.channel} />
                      <span role="img" aria-label={t(`status.${c.status}`)} className={cn("size-2 shrink-0 rounded-full", STATUS_DOT[c.status] ?? "bg-muted-foreground/40")} />
                      <span className="shrink-0 text-end text-xs tabular-nums text-muted-foreground">{fmtRelative(c.lastMessageAt, lang)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        ) : null}

        {/* Workspace activity — the real audit feed (ADMIN-only endpoint; the
            card is hidden below ADMIN instead of mounting a 403ing query). */}
        {isAdmin ? (
          <SectionCard title={t("an.activityTitle")} contentClassName="p-0">
            {activity.isLoading ? (
              <div className="flex flex-col gap-3 p-4" aria-hidden>
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <Skeleton className="size-8 rounded-lg" />
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <Skeleton className="h-3.5 w-3/4" />
                      <Skeleton className="h-3 w-12" />
                    </div>
                  </div>
                ))}
              </div>
            ) : activity.isError ? (
              <div className="p-4">
                <ErrRetry onRetry={() => activity.refetch()} errorMessage={errorMessage(activity.error)} />
              </div>
            ) : !activity.data?.length ? (
              <div className="p-4">
                <EmptyState compact title={t("st.emptyAudit")} />
              </div>
            ) : (
              <ul className="divide-y">
                {activity.data.map((ev) => {
                  const family = ev.action.split(".")[0] ?? "";
                  const Icon = AUDIT_ICON[family] ?? Activity;
                  return (
                    <li key={ev.id} className="flex items-center gap-3 px-4 py-2.5">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted/60 text-muted-foreground">
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium" dir="auto">{auditLabel(ev.action, t)}</span>
                        <span className="block text-xs text-muted-foreground">{fmtRelative(ev.occurredAt, lang)}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </SectionCard>
        ) : null}

        {/* Trending topics — real question themes + the unanswered tally. */}
        <SectionCard title={t("topics.title")}>
          {firstLoad ? (
            <Skeleton className="h-24 w-full rounded-lg" />
          ) : topics.length ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-1.5">
                {/* Chip anatomy for RTL: the Badge base has no gap, so token and
                    count used to glue into "تبدي×1"; flex items are bidi-isolated
                    and the page's RTL direction reordered the neutral × against the
                    digit (read "1×"). dir=auto pins the token to its own script,
                    dir=ltr keeps the count as ×-then-digit in both UI languages. */}
                {topics.map((tp) => (
                  <Badge key={tp.token} variant="secondary" className="max-w-full gap-1.5">
                    <span dir="auto" className="min-w-0 truncate">{tp.token}</span>
                    <span dir="ltr" className="shrink-0 tabular-nums text-muted-foreground">×{fmtNumber(tp.count, lang)}</span>
                  </Badge>
                ))}
              </div>
              {unanswered ? (
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>
                    {t("topics.escalations")}: <span className="font-medium tabular-nums text-foreground">{fmtNumber(unanswered.escalations, lang)}</span>
                  </span>
                  <span>
                    {t("topics.unanswered")}: <span className="font-medium tabular-nums text-foreground">{fmtNumber(unanswered.unresolved, lang)}</span>
                  </span>
                </p>
              ) : null}
            </div>
          ) : (
            <EmptyState compact title={t("topics.empty")} />
          )}
        </SectionCard>
      </div>

      {/* ── Operational deep dive ─────────────────────────────────────────── */}

      {/* Agents table — shared DataTable (ISSUE-101 B3b): sortable numeric
          columns (end-aligned via column meta), kit skeleton rows, sticky
          header + capped scroll; loading/error/empty stay view-owned above. */}
      <SectionCard title={t("an.agentsTitle")} contentClassName="p-0">
        <DataTable
          className="p-4"
          columns={agentColumns}
          data={data?.agents ?? []}
          loading={firstLoad}
          emptyTitle={t("an.noAgents")}
          emptyIcon={Bot}
          pageSize={0}
          stickyHeader
          bodyClassName="max-h-96 overflow-y-auto"
          caption={t("an.agentsTitle")}
        />
      </SectionCard>

      {/* Staff activity (ISSUE-123) — replies in range + current workload.
          Zero-activity members stay visible (honest zeros, not hidden rows). */}
      <SectionCard title={t("an.staffTitle")} contentClassName="p-0">
        <DataTable
          className="p-4"
          columns={staffColumns}
          data={staffRows}
          loading={firstLoad}
          emptyTitle={t("an.noStaff")}
          emptyIcon={Users}
          pageSize={0}
          stickyHeader
          bodyClassName="max-h-96 overflow-y-auto"
          caption={t("an.staffTitle")}
        />
        <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">{t("an.staffNote")}</p>
      </SectionCard>

      {/* ISSUE-125 — knowledge gaps: the questions the knowledge base fails
          to answer, ranked by frequency. The actionable partner of the
          cited-answers stat above — it tells the operator what to write next.
          Row action deep-links into the most recent asking thread. */}
      <SectionCard title={t("an.gapsTitle")} contentClassName="p-0">
        <DataTable
          className="p-4"
          columns={gapColumns}
          data={gaps?.items ?? []}
          loading={firstLoad}
          emptyTitle={t("an.gapsEmpty")}
          emptyIcon={BookX}
          pageSize={0}
          stickyHeader
          bodyClassName="max-h-96 overflow-y-auto"
          caption={t("an.gapsTitle")}
        />
        <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">
          {t("an.gapsNote")}
          {gaps?.capped ? ` · ${t("an.gapsCapped")}` : ""}
        </p>
      </SectionCard>

      <div className="grid gap-4 md:grid-cols-2">
        {/* ISSUE-123 — appointment lifecycle funnel: journey-card grammar
            (dot + label + count chips). Exit statuses carry the destructive
            dot; zero-count steps stay visible but muted — the funnel shape is
            stable across periods. */}
        <SectionCard title={t("an.apptTitle")}>
          {firstLoad ? (
            <Skeleton className="h-14 w-full rounded-lg" />
          ) : totalAppts === 0 ? (
            <EmptyState compact title={t("an.apptEmpty")} />
          ) : (
            <div className="flex flex-col gap-3">
              <ol className="flex flex-wrap items-center gap-x-2 gap-y-2">
                {apptFunnel.map((s, i) => {
                  const isExit = s.status === "CANCELLED" || s.status === "REJECTED";
                  const reached = s.count > 0;
                  return (
                    <li key={s.status} className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn("size-2 shrink-0 rounded-full", reached ? (isExit ? "bg-destructive" : "bg-primary") : "bg-border")}
                        aria-hidden
                      />
                      <span className={cn("text-sm", reached ? "font-medium" : "text-muted-foreground")}>
                        {t(`status.${s.status}`)}
                      </span>
                      <span className="text-xs tabular-nums text-muted-foreground">{fmtNumber(s.count, lang)}</span>
                      {i < apptFunnel.length - 1 ? (
                        <span className="ms-1 text-muted-foreground/50" aria-hidden>·</span>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
              <p className="text-xs text-muted-foreground">{t("an.apptNote")}</p>
            </div>
          )}
        </SectionCard>

        {/* Product journey funnel (ISSUE-110 phase 7) — the org's lifetime
            setup/growth progress from the funnel events. Informational only
            (no primary action lives here). */}
        <SectionCard title={t("journey.title")}>
          {firstLoad ? (
            <Skeleton className="h-14 w-full rounded-lg" />
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-xs text-muted-foreground">{t("journey.desc")}</p>
              <ol className="flex flex-wrap items-center gap-x-2 gap-y-2">
                {journeySteps.map((s, i) => (
                  <li key={s.key} className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={cn("size-2 shrink-0 rounded-full", s.at ? "bg-primary" : "bg-border")}
                      aria-hidden
                    />
                    <span className={cn("text-sm", s.at ? "font-medium" : "text-muted-foreground")}>{s.label}</span>
                    {s.at ? (
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {t("journey.reached", { date: fmtDate(s.at, lang) })}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">{t("journey.notReached")}</span>
                    )}
                    {i < journeySteps.length - 1 ? (
                      <span className="ms-1 text-muted-foreground/50" aria-hidden>·</span>
                    ) : null}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </SectionCard>
      </div>

      {/* Usage panel — the whole card is gated so lesser roles never see an
          empty titled shell (was: title rendered, body null). */}
      {can(activeRole, "ADMIN") && (
      <SectionCard title={t("an.usageTitle")}>
        {/* Usage/tokens/provider-cost is the billing & plan aspect — admins
            only. Viewers and operators get pure operational analytics. */}
        {firstLoad ? (
          <Skeleton className="h-24 w-full rounded-lg" />
        ) : usage ? (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="flex flex-col gap-4">
              <UsageMeter label={t("an.meterMessages")} used={usage.usedMessages} limit={usage.limitMessages} lang={lang} />
              <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
                <span className="text-muted-foreground">
                  {t("an.tokensIn")}: <span className="font-medium tabular-nums text-foreground">{fmtNumber(totals?.inputTokens ?? 0, lang)}</span>
                </span>
                <span className="text-muted-foreground">
                  {t("an.tokensOut")}: <span className="font-medium tabular-nums text-foreground">{fmtNumber(totals?.outputTokens ?? 0, lang)}</span>
                </span>
                <span className="text-muted-foreground">
                  {t("an.kpiUsage")}: <span className="font-medium tabular-nums text-foreground">{fmtNumber(totals?.billableUnits ?? 0, lang)}</span>
                </span>
                <span className="text-muted-foreground">
                  {t("an.providerCost")}: <span className="font-medium tabular-nums text-foreground">{fmtCost(totals?.providerCost ?? 0, lang)}</span>
                </span>
              </div>
            </div>
            <div className="flex flex-col gap-1.5 self-end text-xs text-muted-foreground">
              <p>{t("an.costNote")}</p>
              <p>{t("an.renewNote")}</p>
            </div>
          </div>
        ) : null}
      </SectionCard>
      )}
      </>
      )}
    </div>
  );
}
