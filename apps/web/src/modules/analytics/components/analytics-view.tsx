import { redirect } from "next/navigation";

import { Button, buttonVariants } from "@workspace/ui-web/button";
import { Card, CardContent, CardHeader } from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { getTranslation } from "~/lib/i18n";
import { AgentEmptyState } from "~/modules/agents/components/agent-empty-state";
import { AgentFilter } from "~/modules/analytics/components/agent-filter";
import { PageHeader } from "~/modules/common/layout/dashboard/page-header";
import { TurboLink } from "~/modules/common/turbo-link";
import { ConversationsChart } from "~/modules/overview/components/conversations-chart-lazy";
import {
  loadOverviewResult,
  Metric,
  metricDelta,
  OverviewError,
  PeriodSwitch,
} from "~/modules/overview/components/overview-parts";
import {
  ANALYTICS_PERIODS,
  formatCostPerReply,
  formatCount,
  formatDay,
  formatShare,
} from "~/modules/overview/lib/format";

import type { Overview, T } from "~/modules/overview/components/overview-parts";
import type { OverviewPeriod } from "~/modules/overview/lib/format";

/**
 * Workspace Analytics (issue #89): the Home's overview read for 7, 30 or 90
 * UTC days, with deltas against the previous equal period, CSAT, a daily
 * chart (lazy, client-only) and volume by channel. Guidance instead of empty
 * charts until there is data. Issue #105: filtered to one agent through
 * `?agent=`, and downloadable as CSV for the same period and agent.
 */
export async function AnalyticsView({
  slug,
  organizationId,
  period,
  agentId,
}: {
  slug: string;
  organizationId: string;
  period: OverviewPeriod;
  agentId: string | null;
}) {
  const [{ t, i18n }, result] = await Promise.all([
    getTranslation({ ns: "dashboard" }),
    loadOverviewResult(organizationId, period, agentId ?? undefined),
  ]);
  const locale = i18n.language;
  const paths = pathsConfig.dashboard.organization(slug);
  // A stale or foreign `?agent=` (deleted agent, old bookmark): drop the
  // filter instead of an error whose Retry would keep it.
  if (agentId && !result.ok && result.notFound) {
    redirect(`${paths.analytics}?${query(period, null)}`);
  }
  const overview = result.ok ? result.overview : null;
  const href = (days: OverviewPeriod) =>
    `${paths.analytics}?${query(days, agentId)}`;
  const exportHref = `/api/organizations/${encodeURIComponent(organizationId)}/overview/export?${new URLSearchParams(
    { days: String(period), ...(agentId ? { agentId } : {}) },
  ).toString()}`;

  const header = (
    <PageHeader
      title={t("analytics.heading")}
      description={t("analytics.description")}
      actions={
        <>
          {overview && overview.agents.length > 1 && (
            <AgentFilter
              label={t("analytics.filter.agent")}
              value={agentId ?? ""}
              options={[
                {
                  value: "",
                  label: t("analytics.filter.allAgents"),
                  href: `${paths.analytics}?${query(period, null)}`,
                },
                ...overview.agents.map((row) => ({
                  value: row.id,
                  label: row.name,
                  href: `${paths.analytics}?${query(period, row.id)}`,
                })),
              ]}
            />
          )}
          <PeriodSwitch
            label={t("home.periodLabel")}
            periods={ANALYTICS_PERIODS}
            period={period}
            href={href}
            periodLabel={(days) => t(`home.period.${days}`)}
          />
          {overview && overview.setup.agentCount > 0 && (
            <a
              href={exportHref}
              download
              data-testid="analytics-export"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <Icons.Download aria-hidden />
              {t("analytics.export")}
            </a>
          )}
        </>
      }
    />
  );

  if (!overview) {
    return (
      <div className="flex w-full flex-col gap-6">
        {header}
        <OverviewError
          title={t("analytics.error.title")}
          description={t("analytics.error.description")}
          retry={t("analytics.error.retry")}
          href={href(period)}
        />
      </div>
    );
  }

  const hasAgent = overview.setup.agentCount > 0;
  // Any number for the period: AI replies and ratings can land in it on
  // conversations that started earlier.
  const hasConversations = overview.totals.conversations > 0;
  const hasData =
    hasConversations ||
    overview.totals.aiReplies > 0 ||
    overview.csat.up + overview.csat.down > 0;

  return (
    <div className="flex w-full flex-col gap-6">
      {header}
      {!hasAgent ? (
        <Guidance
          testId="analytics-empty"
          title={t("analytics.empty.noAgent.title")}
          body={t("analytics.empty.noAgent.body")}
          actions={[
            {
              href: paths.agents.new,
              label: t("analytics.empty.noAgent.action"),
            },
          ]}
        />
      ) : !hasData ? (
        <Guidance
          testId="analytics-empty"
          title={t("analytics.empty.noData.title")}
          body={t("analytics.empty.noData.body")}
          actions={[
            { href: paths.index, label: t("analytics.empty.noData.setup") },
            ...(period < 90
              ? [{ href: href(90), label: t("analytics.empty.noData.widen") }]
              : []),
          ]}
        />
      ) : (
        <>
          <Metrics t={t} overview={overview} locale={locale} period={period} />
          {/* The trend always shows: a no-data state, never a blank half. */}
          <div className="grid gap-6 lg:grid-cols-5">
            <TrendCard
              t={t}
              overview={overview}
              locale={locale}
              period={period}
              wide={!hasConversations}
            />
            {hasConversations && (
              <ChannelsCard t={t} overview={overview} locale={locale} />
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** The Analytics page's query: period, plus the agent when filtered. */
function query(days: OverviewPeriod, agent: string | null) {
  return new URLSearchParams({
    period: String(days),
    ...(agent ? { agent } : {}),
  }).toString();
}

function Guidance({
  testId,
  title,
  body,
  actions,
}: {
  testId: string;
  title: string;
  body: string;
  actions: { href: string; label: string }[];
}) {
  return (
    <div data-testid={testId}>
      <AgentEmptyState
        icon={<Icons.ChartNoAxesGantt />}
        title={title}
        description={body}
      >
        <div className="flex flex-wrap justify-center gap-2">
          {actions.map((action, index) => (
            <Button
              key={action.href}
              size="sm"
              variant={index === 0 ? "default" : "outline"}
              nativeButton={false}
              render={<TurboLink href={action.href} />}
            >
              {action.label}
              {index === 0 && <Icons.ArrowRight className="rtl:-scale-x-100" />}
            </Button>
          ))}
        </div>
      </AgentEmptyState>
    </div>
  );
}

function Metrics({
  t,
  overview,
  locale,
  period,
}: {
  t: T;
  overview: Overview;
  locale: string;
  period: OverviewPeriod;
}) {
  const { totals, previousTotals, csat } = overview;
  const delta = (key: keyof typeof totals) =>
    metricDelta(t, totals[key], previousTotals[key], period, locale);
  const handedOffShare = formatShare(
    totals.handedOff,
    totals.conversations,
    locale,
  );
  const unansweredShare = formatShare(
    totals.unanswered,
    totals.aiReplies,
    locale,
  );
  const ratings = csat.up + csat.down;
  const noData = t("home.metrics.noData");
  const noConversations =
    totals.conversations === 0 && previousTotals.conversations === 0;
  const noReplies = totals.aiReplies === 0 && previousTotals.aiReplies === 0;
  return (
    <section aria-labelledby="analytics-metrics">
      <h2 id="analytics-metrics" className="sr-only">
        {t("analytics.metrics.title")}
      </h2>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Metric
          label={t("home.metrics.conversations")}
          value={formatCount(totals.conversations, locale)}
          delta={delta("conversations")}
          empty={noConversations ? noData : null}
        />
        <Metric
          label={t("home.metrics.handedOff")}
          value={formatCount(totals.handedOff, locale)}
          delta={delta("handedOff")}
          empty={noConversations ? noData : null}
          note={
            handedOffShare &&
            t("home.metrics.share", { percent: handedOffShare })
          }
        />
        <Metric
          label={t("home.metrics.unanswered")}
          value={formatCount(totals.unanswered, locale)}
          delta={delta("unanswered")}
          empty={noReplies ? noData : null}
          note={
            unansweredShare &&
            t("home.metrics.unansweredShare", { percent: unansweredShare })
          }
        />
        <Metric
          label={t("analytics.metrics.csat")}
          value={formatShare(csat.up, ratings, locale) ?? ""}
          empty={ratings === 0 ? t("analytics.metrics.csatNone") : null}
          note={
            ratings > 0
              ? t("analytics.metrics.csatNote", {
                  up: formatCount(csat.up, locale),
                  down: formatCount(csat.down, locale),
                })
              : null
          }
        />
        <Metric
          label={t("analytics.metrics.costPerReply")}
          value={
            formatCostPerReply(
              totals.aiCostUsd,
              totals.aiModelReplies,
              locale,
            ) ?? ""
          }
          empty={totals.aiModelReplies === 0 ? noData : null}
          note={
            totals.aiModelReplies > 0
              ? t("analytics.metrics.costPerReplyNote", {
                  credits: formatCount(totals.aiCredits, locale),
                  replies: formatCount(totals.aiModelReplies, locale),
                })
              : null
          }
        />
      </dl>
    </section>
  );
}

function TrendCard({
  t,
  overview,
  locale,
  period,
  wide,
}: {
  t: T;
  overview: Overview;
  locale: string;
  period: OverviewPeriod;
  /** No channels card next to it: take the whole row. */
  wide: boolean;
}) {
  const { series, totals } = overview;
  const first = series[0]?.date;
  const last = series.at(-1)?.date;
  return (
    <Card
      data-testid="analytics-trend"
      className={wide ? "min-w-0 lg:col-span-5" : "min-w-0 lg:col-span-3"}
    >
      <CardHeader className="gap-1 space-y-0 p-4 sm:p-5">
        <h2 className="font-heading font-semibold">
          {t("analytics.chart.title")}
        </h2>
        <p className="text-muted-foreground text-sm">
          {t("analytics.chart.summary", {
            period: t(`home.period.${period}`),
            total: formatCount(totals.conversations, locale),
            handedOff: formatCount(totals.handedOff, locale),
          })}
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 px-4 pb-4 sm:px-5 sm:pb-5">
        <ConversationsChart
          series={series}
          withHandoffs
          summary={
            first && last
              ? t("home.periodRange", {
                  from: formatDay(first, locale, "long"),
                  to: formatDay(last, locale, "long"),
                })
              : null
          }
          emptyMessage={t("analytics.chart.empty", {
            period: t(`home.period.${period}`),
          })}
        />
        <details className="border-t pt-2 text-sm">
          <summary className="text-muted-foreground hover:text-foreground min-h-6 cursor-pointer py-1">
            {t("home.chart.showTable")}
          </summary>
          <div className="max-h-80 overflow-y-auto">
            <table className="mt-2 w-full text-sm">
              <caption className="sr-only">
                {t("analytics.chart.title")}
              </caption>
              <thead>
                <tr className="text-muted-foreground border-b">
                  <th scope="col" className="py-1 text-start font-medium">
                    {t("home.chart.date")}
                  </th>
                  <th scope="col" className="py-1 text-end font-medium">
                    {t("home.chart.conversations")}
                  </th>
                  <th scope="col" className="py-1 text-end font-medium">
                    {t("home.metrics.handedOff")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {series.map((point) => (
                  <tr key={point.date} className="border-b last:border-0">
                    <td className="py-1">
                      {formatDay(point.date, locale, "long")}
                    </td>
                    <td className="py-1 text-end tabular-nums">
                      {formatCount(point.conversations, locale)}
                    </td>
                    <td className="py-1 text-end tabular-nums">
                      {formatCount(point.handedOff, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

const CHANNEL_LABELS = {
  widget: "inbox.channels.widget",
  hosted: "inbox.channels.hosted",
  api: "inbox.channels.api",
  whatsapp: "inbox.channels.whatsapp",
  email: "inbox.channels.email",
  playground: "inbox.channels.playground",
} as const;

/**
 * Volume by channel as plain bars (no chart library): widths are inline-size
 * percentages from the start edge, so they follow the reading direction.
 */
function ChannelsCard({
  t,
  overview,
  locale,
}: {
  t: T;
  overview: Overview;
  locale: string;
}) {
  const { channels, totals } = overview;
  const busiest = channels[0]?.conversations ?? 0;
  return (
    <Card className="min-w-0 lg:col-span-2">
      <CardHeader className="gap-1 space-y-0 p-4 sm:p-5">
        <h2 className="font-heading font-semibold">
          {t("analytics.channels.title")}
        </h2>
        <p className="text-muted-foreground text-sm">
          {t("analytics.channels.description")}
        </p>
      </CardHeader>
      <CardContent className="px-4 pb-4 sm:px-5 sm:pb-5">
        <ul className="flex flex-col gap-4" data-testid="analytics-channels">
          {channels.map((row) => {
            const share = formatShare(
              row.conversations,
              totals.conversations,
              locale,
            );
            return (
              <li
                key={row.channel}
                data-channel={row.channel}
                className="flex flex-col gap-2 border-b pb-4 last:border-0 last:pb-0"
              >
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium">
                    {t(CHANNEL_LABELS[row.channel])}
                  </span>
                  <span className="tabular-nums">
                    {formatCount(row.conversations, locale)}
                    {share && (
                      <span className="text-muted-foreground">
                        {" "}
                        · {t("analytics.channels.share", { percent: share })}
                      </span>
                    )}
                  </span>
                </div>
                <div aria-hidden className="bg-muted h-2 rounded-full">
                  <div
                    className="bg-chart-1 h-2 rounded-full"
                    style={{
                      inlineSize: `${busiest > 0 ? (row.conversations / busiest) * 100 : 0}%`,
                    }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
