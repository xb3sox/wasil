"use client";
// Analytics — period chips + custom range, KPI grid, growth & leads charts, agents table, usage panel.
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { arSA, enUS } from "date-fns/locale";
import type { DateRange } from "react-day-picker";
import {
  AlertTriangle, Bot, CalendarDays, CheckCircle2, Coins, Download, MessageSquare, MessagesSquare,
  RefreshCw, Target, ThumbsDown, ThumbsUp, UserPlus, Users,
} from "lucide-react";
import type { AnalyticsRange } from "@/lib/types";
import {
  api,
  ApiError,
  errorMessage,
  getActiveOrgClientId,
  getSessionToken,
} from "@/lib/api";
import { pluralAr, useI18n } from "@/lib/i18n";
import { useApp, can } from "@/lib/store";
import { fmtCost, fmtDayLabel, fmtNumber, percent } from "@/lib/format";
import { EmptyState, ErrRetry, PageHeader, SectionCard, Spinner, StatCard, UsageMeter } from "@/components/shared/ui-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const TICK = { fontSize: 11, fill: "var(--muted-foreground)" };

const RANGES: { key: Exclude<AnalyticsRange["key"], "custom">; labelKey: string }[] = [
  { key: "today", labelKey: "an.rangeToday" },
  { key: "7d", labelKey: "an.range7" },
  { key: "30d", labelKey: "an.range30" },
];

/** Auth headers mirroring api.ts request() — bearer token + active-org for embedded iframes. */
function requestAuthHeaders(): Record<string, string> {
  const h: Record<string, string> = {};
  const token = getSessionToken();
  if (token) h["authorization"] = `Bearer ${token}`;
  const org = getActiveOrgClientId();
  if (org) h["x-active-org"] = org;
  return h;
}

/**
 * CSV export via fetch + blob download (mirrors leads-view).
 * `window.location.href` downloads gave no error signal — a failed export
 * navigated the whole dashboard to the JSON error body. Preserves the server
 * filename from Content-Disposition and revokes the object URL once the
 * browser has picked the download up.
 */
async function downloadCsv(path: string, fallbackName: string): Promise<void> {
  const res = await fetch(path, { headers: requestAuthHeaders() });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
    throw new ApiError(body?.code ?? "INTERNAL", body?.message ?? res.statusText, res.status);
  }
  const cd = res.headers.get("content-disposition");
  const m = cd ? /filename="?([^";]+)"?/i.exec(cd) : null;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = m?.[1] ?? fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AnalyticsView() {
  const { t, lang } = useI18n();
  const activeRole = useApp((s) => s.activeRole);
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
  const unanswered = data?.unanswered;
  const growthSeries = (data?.series ?? []).map((p) => ({
    day: p.day,
    conversations: p.conversations,
    leads: p.leads,
  }));
  const leadsStatus = (data?.leadsByStatus ?? []).map((s) => ({
    label: t(`status.${s.status}`),
    count: s.count,
  }));
  const usage = data?.usage;

  // shadcn chart configs — labels follow the UI language, colors resolve via
  // ChartStyle-injected `--color-<key>` tokens (visual parity with the old
  // hardcoded `--chart-*` strokes).
  const growthConfig = {
    conversations: { label: t("an.seriesConversations"), color: "var(--chart-1)" },
    leads: { label: t("an.seriesLeads"), color: "var(--chart-3)" },
  } satisfies ChartConfig;
  const leadsConfig = {
    count: { label: t("an.count"), color: "var(--chart-2)" },
  } satisfies ChartConfig;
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

      {/* Full-query failure — never show the "all zeros / nothing here" state,
          which would actively mislead the user into thinking the account is empty. */}
      {analytics.isError && !data ? (
        <ErrRetry onRetry={() => void analytics.refetch()} />
      ) : (
      <>
      {/* KPI grid — 9 cards land as a clean 3×3 on sm+ */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard label={t("an.kpiConversations")} value={fmtNumber(totals?.conversations ?? 0, lang)} icon={MessageSquare} loading={analytics.isLoading && !data} />
        <StatCard label={t("an.kpiMessages")} value={fmtNumber(totals?.messages ?? 0, lang)} icon={MessagesSquare} loading={analytics.isLoading && !data} />
        <StatCard label={t("an.kpiAiHandled")} value={fmtNumber(totals?.aiHandled ?? 0, lang)} icon={Bot} loading={analytics.isLoading && !data} />
        <StatCard label={t("an.kpiEscalations")} value={fmtNumber(totals?.escalations ?? 0, lang)} icon={Users} loading={analytics.isLoading && !data} />
        <StatCard label={t("an.kpiResolved")} value={fmtNumber(totals?.resolved ?? 0, lang)} icon={CheckCircle2} loading={analytics.isLoading && !data} />
        <StatCard
          label={t("an.resolutionRate")}
          value={totals?.resolutionRate == null ? "—" : `${fmtNumber(totals.resolutionRate, lang)}%`}
          icon={Target}
          loading={analytics.isLoading && !data}
        />
        <StatCard label={t("an.kpiLeads")} value={fmtNumber(totals?.leads ?? 0, lang)} icon={UserPlus} loading={analytics.isLoading && !data} />
        <StatCard label={t("an.kpiAppointments")} value={fmtNumber(totals?.appointments ?? 0, lang)} icon={CalendarDays} loading={analytics.isLoading && !data} />
        <StatCard
          label={t("an.kpiUsage")}
          value={fmtNumber(totals?.billableUnits ?? 0, lang)}
          hint={t("an.kpiUsageHint")}
          icon={Coins}
          loading={analytics.isLoading && !data}
          tone="primary"
        />
      </div>

      {/* CSAT + trending topics — optional overview fields, rendered only once
          the shared query resolves so the KPI skeleton covers both grids. */}
      <div className="grid gap-4 md:grid-cols-2">
        <SectionCard title={t("csat.title")}>
          {analytics.isLoading && !data ? (
            <Skeleton className="h-16 w-full rounded-lg" />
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
            <p className="py-6 text-center text-sm text-muted-foreground">{t("csat.noRatings")}</p>
          )}
        </SectionCard>

        <SectionCard title={t("topics.title")}>
          {analytics.isLoading && !data ? (
            <Skeleton className="h-16 w-full rounded-lg" />
          ) : topics.length ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-1.5">
                {topics.map((tp) => (
                  <Badge key={tp.token} variant="secondary" className="max-w-full">
                    <span className="truncate">{tp.token}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">×{fmtNumber(tp.count, lang)}</span>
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
            <p className="py-6 text-center text-sm text-muted-foreground">{t("topics.empty")}</p>
          )}
        </SectionCard>
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title={t("an.chartGrowth")}>
          {analytics.isLoading && !data ? (
            <Skeleton className="h-[260px] w-full rounded-lg" />
          ) : analytics.isError ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-destructive">
              <AlertTriangle className="size-4" />
              <span>{errorMessage(analytics.error)}</span>
              <Button variant="outline" size="sm" onClick={() => analytics.refetch()}>
                <RefreshCw className="size-3.5" />
                {t("common.retry")}
              </Button>
            </div>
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
          ) : leadsStatus.every((s) => s.count === 0) ? (
            <EmptyState title={t("an.chartLeadsStatus")} description={t("an.noLeads")} />
          ) : (
            <div dir="ltr">
              <ChartContainer config={leadsConfig} className="h-[260px] w-full">
                <BarChart data={leadsStatus} margin={{ top: 8, bottom: 0, left: 0, right: 8 }}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={false} interval={0} />
                  <YAxis tick={TICK} tickLine={false} axisLine={false} allowDecimals={false} width={34} />
                  <ChartTooltip cursor={{ fill: "var(--muted)" }} wrapperStyle={tipDir} content={<ChartTooltipContent />} />
                  <Bar dataKey="count" fill="var(--color-count)" radius={[6, 6, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ChartContainer>
            </div>
          )}
        </SectionCard>
      </div>

      {/* Agents table */}
      <SectionCard title={t("an.agentsTitle")} contentClassName="p-0">
        {analytics.isLoading && !data ? (
          <div className="flex flex-col gap-3 p-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : !data?.agents.length ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("an.noAgents")}</p>
        ) : (
          <div className="scroll-slim overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("an.colAgent")}</TableHead>
                  <TableHead className="text-end">{t("an.colConversations")}</TableHead>
                  <TableHead className="text-end">{t("an.colMessages")}</TableHead>
                  <TableHead className="text-end">{t("an.colEscalation")}</TableHead>
                  <TableHead className="text-end">{t("an.colLeadRate")}</TableHead>
                  <TableHead className="text-end">{t("an.colCoverage")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.agents.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-medium">{a.name}</TableCell>
                    <TableCell className="text-end tabular-nums">{fmtNumber(a.conversations, lang)}</TableCell>
                    <TableCell className="text-end tabular-nums">{fmtNumber(a.messages, lang)}</TableCell>
                    <TableCell className="text-end tabular-nums">{percent(a.escalationRate)}</TableCell>
                    <TableCell className="text-end tabular-nums">{percent(a.leadRate)}</TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-2">
                        <Progress value={Math.min(100, a.coverage * 100)} className="h-1.5 w-16" aria-label={t("an.colCoverage")} />
                        <span className="w-10 text-end text-xs tabular-nums text-muted-foreground">{percent(a.coverage)}</span>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </SectionCard>

      {/* Usage panel */}
      <SectionCard title={t("an.usageTitle")}>
        {/* Usage/tokens/provider-cost is the billing & plan aspect — admins
            only. Viewers and operators get pure operational analytics. */}
        {!can(activeRole, "ADMIN") ? null : analytics.isLoading && !data ? (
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
      </>
      )}
    </div>
  );
}
