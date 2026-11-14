"use client";
// Overview dashboard — greeting, onboarding checklist, KPIs, charts, recent conversations, quick actions.
import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
  AlertTriangle, BookOpen, Bot, CalendarCheck, CalendarDays, CheckCircle2, Circle, Coins, EyeOff,
  Inbox, MessageSquare, Sparkles, Target, UserPlus, Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { api, errorMessage } from "@/lib/api";
import { useApp, can, type View } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtCost, fmtDayLabel, fmtNumber, fmtRelative, percent } from "@/lib/format";
import { Avatar, EmptyState, ErrRetry, PageHeader, SectionCard, StatCard, STATUS_DOT, destructiveDialogAction } from "@/components/shared/ui-bits";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";

const TOOLTIP_STYLE = {
  background: "var(--card)",
  border: "1px solid var(--border)",
  borderRadius: 12,
  fontSize: 12,
};
// Tooltip direction follows the UI language — a module const forced RTL
// layout on English users' hover tooltips.
const tooltipStyle = (lang: string) => ({ ...TOOLTIP_STYLE, direction: (lang === "ar" ? "rtl" : "ltr") as "rtl" | "ltr" });
const TICK = { fontSize: 11, fill: "var(--muted-foreground)" };
const CHART_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"];

const CHANNEL_KEYS = ["WIDGET", "WHATSAPP", "WHATSAPP_SIM", "PLAYGROUND"] as const;

const STEP_TARGET: Record<string, View> = {
  createAgent: "agents",
  addKnowledge: "knowledge",
  testAgent: "agents",
  publishWidget: "channels",
  connectWhatsapp: "channels",
  inviteTeam: "settings",
};

/** Mirrors the sidebar NAV table — overview CTAs must not route lesser roles into 403 views. */
const VIEW_MIN_ROLE: Record<View, "VIEWER" | "SUPPORT_AGENT" | "AGENT_MANAGER" | "ADMIN"> = {
  overview: "VIEWER",
  inbox: "SUPPORT_AGENT",
  agents: "AGENT_MANAGER",
  "agent-detail": "AGENT_MANAGER",
  knowledge: "AGENT_MANAGER",
  leads: "SUPPORT_AGENT",
  contacts: "SUPPORT_AGENT",
  appointments: "SUPPORT_AGENT",
  analytics: "VIEWER",
  channels: "ADMIN",
  billing: "ADMIN",
  settings: "ADMIN",
  platform: "VIEWER",
  help: "VIEWER",
};

const STEP_LABEL: Record<string, string> = {
  createAgent: "ov.stepCreateAgent",
  addKnowledge: "ov.stepAddKnowledge",
  testAgent: "ov.stepTestAgent",
  publishWidget: "ov.stepPublishWidget",
  connectWhatsapp: "ov.stepConnectWhatsapp",
  inviteTeam: "ov.stepInviteTeam",
};

const CHANNEL_LABEL: Record<string, string> = {
  WIDGET: "ov.channelWidget",
  WHATSAPP: "ov.channelWhatsapp",
  WHATSAPP_SIM: "ov.channelWhatsappSim",
  PLAYGROUND: "ov.channelPlayground",
};

export function OverviewView() {
  const { t, lang } = useI18n();
  const user = useApp((s) => s.user);
  const navigate = useApp((s) => s.navigate);
  const activeRole = useApp((s) => s.activeRole);
  const qc = useQueryClient();

  const firstName = user?.name?.split(/\s+/)[0] ?? "";
  const todayLong = useMemo(
    () =>
      new Intl.DateTimeFormat(lang === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", {
        timeZone: "Asia/Riyadh",
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date()),
    [lang],
  );

  const onboarding = useQuery({ queryKey: ["onboarding"], queryFn: () => api.onboarding.get() });
  const analytics = useQuery({
    queryKey: ["analytics", "7d"],
    queryFn: () => api.analytics.overview({ key: "7d" }),
    staleTime: 30_000,
  });
  // Sandbox-only affordance gate (ARCH-06): the demo seed button renders only
  // when the deployment reports demoMode. One-shot fetch (staleTime: Infinity).
  const config = useQuery({
    queryKey: ["config"],
    queryFn: () => api.config(),
    staleTime: Infinity,
  });
  const recent = useQuery({
    queryKey: ["conversations-recent"],
    queryFn: () => api.conversations.list(),
    select: (rows) => rows.slice(0, 5),
    // /api/conversations requires SUPPORT_AGENT — a VIEWER's overview must not
    // mount a query that 403s into a permanent error card.
    enabled: can(activeRole, "SUPPORT_AGENT"),
  });

  const setDismissed = useMutation({
    mutationFn: (dismissed: boolean) => api.org.update({ onboardingDismissed: dismissed }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["onboarding"] }),
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const seed = useMutation({
    mutationFn: () => api.demo.seed(),
    onSuccess: () => {
      toast.success(t("common.success"), { description: t("ov.seedToast") });
      qc.invalidateQueries();
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const totals = analytics.data?.totals;
  const isEmptyAccount =
    !!totals && totals.conversations === 0 && totals.messages === 0 && totals.leads === 0 && totals.appointments === 0;

  const steps = onboarding.data?.steps ?? [];
  const doneCount = steps.filter((s) => s.done).length;
  const allDone = steps.length > 0 && doneCount === steps.length;
  // The setup checklist is an owner/admin journey (create agent, knowledge,
  // install widget). Frontline roles see the operational dashboard instead —
  // not a half-checked list they cannot act on.
  const showOnboarding = can(activeRole, "AGENT_MANAGER");

  const flowSeries = (analytics.data?.series ?? []).map((p) => ({
    day: p.day,
    conversations: p.conversations,
    messages: p.messages,
  }));
  const channelData = useMemo(() => {
    const byChannel = analytics.data?.byChannel ?? [];
    return CHANNEL_KEYS.map((key, i) => ({
      key,
      label: t(CHANNEL_LABEL[key]),
      value: byChannel.find((c) => c.channel === key)?.count ?? 0,
      fill: CHART_COLORS[i % CHART_COLORS.length],
    })).filter((d) => d.value > 0 || byChannel.length === 0);
  }, [analytics.data, t]);

  const escPct = totals && totals.conversations > 0 ? totals.escalations / totals.conversations : 0;

  return (
    <div className="flex flex-col gap-6" data-view="overview">
      {/* Greeting */}
      <PageHeader
        title={t("ov.greeting", { name: firstName })}
        subtitle={t("ov.todayIs", { date: todayLong })}
        actions={
          showOnboarding && onboarding.data?.dismissed ? (
            <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setDismissed.mutate(false)}>
              {t("ov.show")}
            </Button>
          ) : null
        }
      />

      {/* Onboarding checklist — managers+ only (see showOnboarding) */}
      {showOnboarding && onboarding.isLoading ? (
        <Skeleton className="h-44 w-full rounded-xl" />
      ) : showOnboarding && onboarding.data && !onboarding.data.dismissed ? (
        <SectionCard
          title={t("ov.checklistTitle")}
          subtitle={t("ov.checklistSub")}
          actions={
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold tabular-nums text-foreground" aria-label={t("ov.progressLabel", { done: fmtNumber(doneCount, lang), total: fmtNumber(steps.length, lang) })}>
                {t("ov.progressFraction", { done: fmtNumber(doneCount, lang), total: fmtNumber(steps.length, lang) })}
              </span>
              <Button variant="ghost" size="icon" className="size-11 text-muted-foreground sm:size-9" aria-label={t("ov.hide")} onClick={() => setDismissed.mutate(true)}>
                <EyeOff className="size-4" />
              </Button>
            </div>
          }
        >
          <div className="mb-3">
            <Progress value={steps.length ? (doneCount / steps.length) * 100 : 0} aria-label={t("ov.checklistTitle")} />
          </div>
          {allDone ? (
            <p className="flex items-center gap-2 py-2 text-sm font-medium text-success">
              <CheckCircle2 className="size-5 fill-success/20 text-success" />
              {t("ov.allDone")}
            </p>
          ) : (
            <ul className="divide-y">
              {steps.map((step) => {
                const target = STEP_TARGET[step.key] ?? "agents";
                const labelKey = STEP_LABEL[step.key];
                const canOpen = can(activeRole, VIEW_MIN_ROLE[target]);
                return (
                  <li key={step.key} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {step.done ? (
                        <CheckCircle2 className="size-5 shrink-0 fill-primary text-primary-foreground" aria-hidden />
                      ) : (
                        <Circle className="size-5 shrink-0 text-muted-foreground/50" aria-hidden />
                      )}
                      <span className={step.done ? "text-sm text-muted-foreground line-through" : "text-sm font-medium"}>
                        {labelKey ? t(labelKey) : step.key}
                      </span>
                    </div>
                    {!step.done && canOpen ? (
                      <Button variant="outline" size="sm" onClick={() => navigate(target)}>
                        {t("ov.start")}
                      </Button>
                    ) : step.done ? (
                      <span className="text-xs text-success">{t("ov.done")}</span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </SectionCard>
      ) : null}

      {/* Empty-account hero */}
      {analytics.isLoading ? (
        <Skeleton className="h-40 w-full rounded-xl" />
      ) : analytics.isError ? (
        <ErrRetry onRetry={() => analytics.refetch()} />
      ) : isEmptyAccount ? (
        <EmptyState
          icon={Sparkles}
          title={t("ov.heroTitle")}
          description={t("ov.heroDesc")}
          action={
            // can() is monotonic — AGENT_MANAGER already covers ADMIN+OWNER.
            can(activeRole, "AGENT_MANAGER") ? (
              <div className="flex flex-col items-center gap-2 sm:flex-row">
                {can(activeRole, "AGENT_MANAGER") ? (
                  <Button onClick={() => navigate("agents")}>
                    <Bot className="size-4" aria-hidden />
                    {t("ov.heroCta")}
                  </Button>
                ) : null}
                {can(activeRole, "ADMIN") && config.data?.demoMode ? (
                  // Seeding adds rows to the LIVE workspace — confirm first
                  // (shared destructive-dialog action styling from ui-bits).
                  // Hidden entirely outside demo mode (production).
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="outline" disabled={seed.isPending}>
                        <Sparkles className="size-4" aria-hidden />
                        {seed.isPending ? t("common.loading") : t("ov.heroSeed")}
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>{t("shellfix.seedTitle")}</AlertDialogTitle>
                        <AlertDialogDescription>{t("shellfix.seedDesc")}</AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                        <AlertDialogAction
                          className={destructiveDialogAction}
                          disabled={seed.isPending}
                          onClick={() => seed.mutate()}
                        >
                          {t("common.confirm")}
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                ) : null}
              </div>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* KPI row — 6 cards for admins (2×3 on sm/lg, one row of 6 on xl);
              non-admin roles see 5, so xl drops to 5 columns and never leaves
              a ragged empty cell. */}
          <div className={can(activeRole, "ADMIN") ? "grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6" : "grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5"}>
            <StatCard label={t("ov.kpiConversations")} value={fmtNumber(totals?.conversations ?? 0, lang)} icon={MessageSquare} loading={analytics.isLoading} />
            <StatCard label={t("ov.kpiLeads")} value={fmtNumber(totals?.leads ?? 0, lang)} icon={Users} loading={analytics.isLoading} />
            <StatCard label={t("ov.kpiAppointments")} value={fmtNumber(totals?.appointments ?? 0, lang)} icon={CalendarDays} loading={analytics.isLoading} />
            <StatCard
              label={t("ov.kpiEscalation")}
              value={percent(escPct)}
              hint={t("ov.kpiEscalationHint")}
              icon={AlertTriangle}
              loading={analytics.isLoading}
            />
            <StatCard
              label={t("ov.resolutionRate")}
              value={totals?.resolutionRate == null ? "—" : `${fmtNumber(totals.resolutionRate, lang)}%`}
              icon={Target}
              loading={analytics.isLoading}
            />
            {/* Provider cost is a finance/plan metric — admins only. Operators
                and viewers get the operational picture without billing data. */}
            {can(activeRole, "ADMIN") ? (
              <StatCard
                label={t("ov.kpiCost")}
                value={fmtCost(totals?.providerCost ?? 0, lang)}
                icon={Coins}
                loading={analytics.isLoading}
                tone="primary"
              />
            ) : null}
          </div>

          {/* Charts row */}
          <div className="grid gap-4 lg:grid-cols-3">
            <SectionCard title={t("ov.chartFlow")} className="lg:col-span-2">
              {analytics.isLoading ? (
                <Skeleton className="h-[260px] w-full rounded-lg" />
              ) : (
                <div dir="ltr">
                  <ResponsiveContainer width="100%" height={260}>
                    <AreaChart data={flowSeries} margin={{ top: 8, bottom: 0, left: 0, right: 8 }}>
                      <defs>
                        <linearGradient id="ovGradConv" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.25} />
                          <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="ovGradMsg" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.25} />
                          <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="day" tick={TICK} tickFormatter={(d: string) => fmtDayLabel(d, lang)} tickLine={false} axisLine={false} minTickGap={24} />
                      <YAxis tick={TICK} tickLine={false} axisLine={false} allowDecimals={false} width={34} />
                      <Tooltip contentStyle={tooltipStyle(lang)} labelFormatter={(d) => fmtDayLabel(String(d), lang)} />
                      <Area type="monotone" dataKey="conversations" name={t("ov.seriesConversations")} stroke="var(--chart-1)" strokeWidth={2} fill="url(#ovGradConv)" />
                      <Area type="monotone" dataKey="messages" name={t("ov.seriesMessages")} stroke="var(--chart-2)" strokeWidth={2} fill="url(#ovGradMsg)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </SectionCard>

            <SectionCard title={t("ov.chartChannels")}>
              {analytics.isLoading ? (
                <Skeleton className="h-[260px] w-full rounded-lg" />
              ) : (
                <>
                  {/* Sector names: Recharts marks each sector role="img" and
                      its accessibilityLayer keeps the chart keyboard-operable
                      (svg must stay focusable) — so sectors are NAMED via
                      Cell aria-label rather than hidden; the legend below
                      carries the values for everyone. */}
                  <div dir="ltr">
                    <ResponsiveContainer width="100%" height={190}>
                      <PieChart>
                        <Pie data={channelData} dataKey="value" nameKey="label" innerRadius={55} outerRadius={82} paddingAngle={3} strokeWidth={0}>
                          {channelData.map((d) => (
                            <Cell key={d.key} fill={d.fill} aria-label={d.label} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={tooltipStyle(lang)} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <ul className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5">
                    {channelData.map((d) => (
                      <li key={d.key} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="size-2.5 rounded-full" style={{ background: d.fill }} aria-hidden />
                        {d.label}
                        <span className="tabular-nums">{fmtNumber(d.value, lang)}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </SectionCard>
          </div>

          {/* Bottom row */}
          <div className="grid gap-4 lg:grid-cols-3">
            {can(activeRole, "SUPPORT_AGENT") ? (
              <SectionCard
                title={t("ov.recent")}
                className="lg:col-span-2"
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
                <ErrRetry onRetry={() => recent.refetch()} />
              ) : !recent.data?.length ? (
                <div className="p-4">
                  <EmptyState
                    icon={Inbox}
                    title={t("ov.noConversations")}
                    action={
                      <Button onClick={() => navigate("inbox")}>
                        <Inbox className="size-4" aria-hidden />
                        {t("ov.openInbox")}
                      </Button>
                    }
                  />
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
                        <span role="img" aria-label={t(`status.${c.status}`)} className={cn("size-2 shrink-0 rounded-full", STATUS_DOT[c.status] ?? "bg-muted-foreground/40")} />
                        <span className="shrink-0 text-end text-xs tabular-nums text-muted-foreground">{fmtRelative(c.lastMessageAt, lang)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              </SectionCard>
            ) : null}

            {can(activeRole, "AGENT_MANAGER") || can(activeRole, "SUPPORT_AGENT") || can(activeRole, "ADMIN") ? (
              <SectionCard title={t("ov.quick")}>
                <div className="grid grid-cols-2 gap-3">
                  {can(activeRole, "AGENT_MANAGER") ? (
                    <Button variant="outline" className="h-auto flex-col gap-2 py-4" onClick={() => navigate("agents")}>
                      <Bot className="size-5 text-primary" aria-hidden />
                      <span className="text-xs font-medium">{t("ov.qaAgents")}</span>
                    </Button>
                  ) : null}
                  {can(activeRole, "AGENT_MANAGER") ? (
                    <Button variant="outline" className="h-auto flex-col gap-2 py-4" onClick={() => navigate("knowledge")}>
                      <BookOpen className="size-5 text-primary" aria-hidden />
                      <span className="text-xs font-medium">{t("ov.qaKnowledge")}</span>
                    </Button>
                  ) : null}
                  {can(activeRole, "SUPPORT_AGENT") ? (
                    <Button variant="outline" className="h-auto flex-col gap-2 py-4" onClick={() => navigate("inbox")}>
                      <Inbox className="size-5 text-primary" aria-hidden />
                      <span className="text-xs font-medium">{t("ov.qaInbox")}</span>
                    </Button>
                  ) : null}
                  {can(activeRole, "ADMIN") ? (
                    <Button variant="outline" className="h-auto flex-col gap-2 py-4" onClick={() => navigate("settings")}>
                      <UserPlus className="size-5 text-primary" aria-hidden />
                      <span className="text-xs font-medium">{t("ov.qaInvite")}</span>
                    </Button>
                  ) : null}
                </div>
                <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <CalendarCheck className="size-3.5" aria-hidden />
                  {t("ov.kpiAppointments")}: {fmtNumber(totals?.appointments ?? 0, lang)}
                </p>
              </SectionCard>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
