"use client";
// Analytics — period chips + custom range, KPI grid, growth & leads charts, agents table, usage panel.
import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  Bar, BarChart, CartesianGrid, Cell, Label, Line, LineChart, Pie, PieChart,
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
  Bot, BookOpenCheck, BookX, CalendarDays, CheckCircle2, Coins, Download, ExternalLink, FlaskConical, MessageSquare, MessagesSquare,
  Target, ThumbsDown, ThumbsUp, Timer, UserPlus, Users,
} from "lucide-react";
import type { AnalyticsRange, AnalyticsOverview } from "@/lib/types";
import { buildChartConfig, perEntryConfig, chartToken } from "@/lib/chart-config";
import {
  api,
  downloadCsv,
  errorMessage,
} from "@/lib/api";
import { pluralAr, useI18n } from "@/lib/i18n";
import { useApp, can } from "@/lib/store";
import { fmtCost, fmtDate, fmtDateTime, fmtDayLabel, fmtDuration, fmtNumber, percent } from "@/lib/format";
import { EmptyState, ErrRetry, PageHeader, SectionCard, Spinner, UsageMeter } from "@/components/shared/ui-bits";
import { StatCard } from "@/components/shared/stat-card";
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
  const today = new Date();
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
  // KPI sparkline series (ISSUE-101 B3) — the REAL per-day payloads reshaped
  // for the tiny AreaChart; rates/cost/appointments stay spark-free.
  const convSpark = (data?.series ?? []).map((p) => ({ v: p.conversations }));
  const leadsSpark = (data?.series ?? []).map((p) => ({ v: p.leads }));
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
  // Most-active agents — top 5 by conversations (existing payload only).
  const topAgents = (data?.agents ?? [])
    .slice()
    .sort((a, b) => b.conversations - a.conversations)
    .slice(0, 5)
    .map((a) => ({ name: a.name, conversations: a.conversations }));
  const topAgentsConfig = buildChartConfig([
    { key: "conversations", label: t("an.colConversations"), color: "var(--chart-1)" },
  ]);
  const usage = data?.usage;
  // ISSUE-123 — analytics-truth additions (optional payload fields; every
  // consumer below is null-safe so a cached older response still renders).
  const responseTime = data?.responseTime;
  const grounded = data?.groundedAnswers;
  const apptFunnel = data?.appointmentsByStatus ?? [];
  const totalAppts = apptFunnel.reduce((n, s) => n + s.count, 0);
  const staffRows = data?.staff ?? [];
  const gaps = data?.knowledgeGaps;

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
            <ExternalLink className="size-4" aria-hidden />
          </Button>
        ),
      },
    ],
    [t, lang, navigate],
  );

  // shadcn chart configs — labels follow the UI language, colors resolve via
  // ChartStyle-injected `--color-<key>` tokens; palettes come from the shared
  // chart-config tokens (ISSUE-101 B3).
  const growthConfig = buildChartConfig([
    { key: "conversations", label: t("an.seriesConversations"), color: "var(--chart-1)" },
    { key: "leads", label: t("an.seriesLeads"), color: "var(--chart-3)" },
  ]);
  // Tooltip direction follows the UI language (was hardcoded RTL originally).
  const tipDir = { direction: (lang === "ar" ? "rtl" : "ltr") as "rtl" | "ltr" };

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
                {exporting ? <Spinner className="size-4" /> : <Download className="size-4" aria-hidden />}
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
                    disabled={{ after: today }}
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
      {/* KPI grid — 9 cards land as a clean 3×3 on sm+ */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {/* Hints state only what route.ts actually counts: conversations are
            created-in-range; the message count covers VISITOR+AI senders
            (staff replies excluded) — no invented claims (WASIL honesty). */}
        <StatCard
          label={t("an.kpiConversations")}
          hint={t("an.kpiConversationsHint")}
          value={fmtNumber(totals?.conversations ?? 0, lang)}
          icon={MessageSquare}
          loading={analytics.isLoading && !data}
          spark={{ label: t("an.seriesConversations"), color: "var(--chart-1)", data: convSpark }}
        />
        <StatCard label={t("an.kpiMessages")} hint={t("an.kpiMessagesHint")} value={fmtNumber(totals?.messages ?? 0, lang)} icon={MessagesSquare} loading={analytics.isLoading && !data} />
        <StatCard label={t("an.kpiAiHandled")} value={fmtNumber(totals?.aiHandled ?? 0, lang)} icon={Bot} loading={analytics.isLoading && !data} />
        <StatCard label={t("an.kpiEscalations")} value={fmtNumber(totals?.escalations ?? 0, lang)} icon={Users} loading={analytics.isLoading && !data} />
        <StatCard label={t("an.kpiResolved")} value={fmtNumber(totals?.resolved ?? 0, lang)} icon={CheckCircle2} loading={analytics.isLoading && !data} />
        <StatCard
          label={t("an.resolutionRate")}
          value={totals?.resolutionRate == null ? "—" : `${fmtNumber(totals.resolutionRate, lang)}%`}
          icon={Target}
          loading={analytics.isLoading && !data}
        />
        <StatCard
          label={t("an.kpiLeads")}
          value={fmtNumber(totals?.leads ?? 0, lang)}
          icon={UserPlus}
          loading={analytics.isLoading && !data}
          spark={{ label: t("an.seriesLeads"), color: "var(--chart-3)", data: leadsSpark }}
        />
        <StatCard label={t("an.kpiAppointments")} value={fmtNumber(totals?.appointments ?? 0, lang)} icon={CalendarDays} loading={analytics.isLoading && !data} />
        <StatCard
          label={t("an.kpiUsage")}
          value={fmtNumber(totals?.billableUnits ?? 0, lang)}
          hint={t("an.kpiUsageHint")}
          icon={Coins}
          loading={analytics.isLoading && !data}
          tone="primary"
        />
        {/* ISSUE-123 — FRT: first visitor message → first reply after it.
            "—" (never a fake 0s) when no conversation in range got a reply. */}
        <StatCard
          label={t("an.kpiFrt")}
          value={responseTime && responseTime.measured > 0 ? fmtDuration(responseTime.avgSeconds ?? 0, lang) : "—"}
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
          loading={analytics.isLoading && !data}
        />
        {/* ISSUE-123 — cited-answer rate: AI answers carrying ≥1 knowledge
            citation. Same honest-null grammar as resolution rate. */}
        <StatCard
          label={t("an.kpiGrounded")}
          value={grounded && grounded.total > 0 ? `${fmtNumber(grounded.ratePct ?? 0, lang)}%` : "—"}
          hint={
            grounded && grounded.total > 0
              ? t("an.groundedOf", { n: fmtNumber(grounded.grounded, lang), total: fmtNumber(grounded.total, lang) })
              : t("an.kpiGroundedHint")
          }
          icon={BookOpenCheck}
          loading={analytics.isLoading && !data}
        />
      </div>

      {/* CSAT + trending topics — optional overview fields, rendered only once
          the shared query resolves so the KPI skeleton covers both grids. */}
      <div className="grid gap-4 md:grid-cols-2">
        <SectionCard title={t("csat.title")}>
          {analytics.isLoading && !data ? (
            <Skeleton className="h-24 w-full rounded-lg" />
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
                  <span className="flex items-center gap-1.5 text-primary">
                    <ThumbsUp className="size-4" aria-hidden />
                    {fmtNumber(csat.up, lang)}
                  </span>
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <ThumbsDown className="size-4" aria-hidden />
                    {fmtNumber(csat.down, lang)}
                  </span>
                </div>
              </div>
              {/* Subtle satisfaction meter — same scale as the coverage bar in
                  the agents table. */}
              <Progress value={csat.scorePct ?? 0} className="h-1.5" aria-label={t("csat.title")} />
            </div>
          ) : (
            <EmptyState compact title={t("csat.noRatings")} />
          )}
        </SectionCard>

        <SectionCard title={t("topics.title")}>
          {analytics.isLoading && !data ? (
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

      {/* ISSUE-125 — knowledge gaps: the questions the knowledge base fails
          to answer, ranked by frequency. The actionable partner of the
          cited-answers KPI above — it tells the operator what to write next.
          Row action deep-links into the most recent asking thread. */}
      <SectionCard title={t("an.gapsTitle")} contentClassName="p-0">
        <DataTable
          className="p-4"
          columns={gapColumns}
          data={gaps?.items ?? []}
          loading={analytics.isLoading && !data}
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

      {/* ISSUE-123 — appointment lifecycle funnel: journey-card grammar
          (dot + label + count chips). Exit statuses carry the destructive
          dot; zero-count steps stay visible but muted — the funnel shape is
          stable across periods. */}
      <SectionCard title={t("an.apptTitle")}>
        {analytics.isLoading && !data ? (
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
        {analytics.isLoading && !data ? (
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

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title={t("an.chartGrowth")}>
          {analytics.isLoading && !data ? (
            <Skeleton className="h-[260px] w-full rounded-lg" />
          ) : analytics.isError ? (
            // DS-03 rule: query-level failure renders the shared ErrRetry.
            <ErrRetry onRetry={() => analytics.refetch()} errorMessage={errorMessage(analytics.error)} />
          ) : (
            <div dir="ltr">
              <ChartContainer config={growthConfig} className="h-[260px] w-full">
                <LineChart data={growthSeries} margin={{ top: 8, bottom: 0, left: 0, right: 8 }}>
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
                    content={<ChartTooltipContent labelFormatter={(d) => fmtDayLabel(String(d), lang)} />}
                  />
                  <Line type="monotone" dataKey="conversations" stroke="var(--color-conversations)" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="leads" stroke="var(--color-leads)" strokeWidth={2} strokeDasharray="6 4" dot={false} />
                </LineChart>
              </ChartContainer>
            </div>
          )}
        </SectionCard>

        <SectionCard title={t("an.chartLeadsStatus")}>
          {analytics.isLoading && !data ? (
            <Skeleton className="h-[260px] w-full rounded-lg" />
          ) : leadStatusData.every((s) => s.count === 0) ? (
            <EmptyState title={t("an.chartLeadsStatus")} description={t("an.noLeads")} />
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
      </div>

      {/* Radial resolution gauge + most-active agents (ISSUE-101 B3 — both
          consume the EXISTING overview payload; no new endpoints). */}
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title={t("an.resolutionRate")}>
          {analytics.isLoading && !data ? (
            <Skeleton className="h-[220px] w-full rounded-lg" />
          ) : (
            /* Goal ring: the kit styles the RadialBar background track via
                `[&_.recharts-radial-bar-background-sector]`. The centered
                readout is null-safe ("—" when no conversations in range). */
            <div dir="ltr" className="relative">
              <ChartContainer config={radialConfig} className="aspect-auto h-[220px] w-full">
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
                <span className="text-3xl font-bold tabular-nums">
                  {resolutionRate == null ? "—" : `${fmtNumber(Math.round(resolutionRate), lang)}%`}
                </span>
                <span className="mt-1 text-xs text-muted-foreground">{t("an.resolutionRate")}</span>
              </div>
            </div>
          )}
        </SectionCard>

        <SectionCard title={t("an.chartTopAgents")}>
          {analytics.isLoading && !data ? (
            <Skeleton className="h-[220px] w-full rounded-lg" />
          ) : !data?.agents.length ? (
            // Named zero state — one empty-state grammar across chart cards.
            <EmptyState compact title={t("an.noAgents")} />
          ) : (
            /* Horizontal bar — top 5 by conversations. Name ticks truncate
                (Arabic names render correctly in both directions); single
                series reads its fill from the shared token via the config. */
            <div dir="ltr">
              <ChartContainer config={topAgentsConfig} className="aspect-auto h-[220px] w-full">
                <BarChart data={topAgents} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 0 }}>
                  <CartesianGrid horizontal={false} stroke="var(--border)" strokeDasharray="3 3" />
                  <XAxis type="number" tick={TICK} tickLine={false} axisLine={false} allowDecimals={false} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={96}
                    tick={TICK}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(n: string) => (n.length > 12 ? `${n.slice(0, 11)}…` : n)}
                  />
                  <ChartTooltip cursor={{ fill: "var(--muted)" }} wrapperStyle={tipDir} content={<ChartTooltipContent hideLabel />} />
                  <Bar dataKey="conversations" fill="var(--color-conversations)" radius={6} maxBarSize={24} />
                </BarChart>
              </ChartContainer>
            </div>
          )}
        </SectionCard>
      </div>

      {/* Agents table — shared DataTable (ISSUE-101 B3b): sortable numeric
          columns (end-aligned via column meta), kit skeleton rows, sticky
          header + capped scroll; loading/error/empty stay view-owned above. */}
      <SectionCard title={t("an.agentsTitle")} contentClassName="p-0">
        <DataTable
          className="p-4"
          columns={agentColumns}
          data={data?.agents ?? []}
          loading={analytics.isLoading && !data}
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
          loading={analytics.isLoading && !data}
          emptyTitle={t("an.noStaff")}
          emptyIcon={Users}
          pageSize={0}
          stickyHeader
          bodyClassName="max-h-96 overflow-y-auto"
          caption={t("an.staffTitle")}
        />
        <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">{t("an.staffNote")}</p>
      </SectionCard>

      {/* Usage panel — the whole card is gated so lesser roles never see an
          empty titled shell (was: title rendered, body null). */}
      {can(activeRole, "ADMIN") && (
      <SectionCard title={t("an.usageTitle")}>
        {/* Usage/tokens/provider-cost is the billing & plan aspect — admins
            only. Viewers and operators get pure operational analytics. */}
        {analytics.isLoading && !data ? (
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
                  {t("an.providerCost")}: <span className="font-medium tabular-nums text-foreground">{fmtCost(totals?.providerCost ?? 0, lang)}</span>
                </span>
              </div>
            </div>
            <div className={cn("flex flex-col gap-1.5 self-end text-xs text-muted-foreground")}>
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
