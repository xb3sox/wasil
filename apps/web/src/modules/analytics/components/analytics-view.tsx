import { Button } from "@workspace/ui-web/button";
import { Card, CardContent, CardHeader } from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";
import { ConversationsChart } from "~/modules/overview/components/conversations-chart-lazy";
import {
  loadOverview,
  Metric,
  metricDelta,
  OverviewError,
  PeriodSwitch,
} from "~/modules/overview/components/overview-parts";
import {
  ANALYTICS_PERIODS,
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
 * charts until there is data.
 */
export async function AnalyticsView({
  slug,
  organizationId,
  period,
}: {
  slug: string;
  organizationId: string;
  period: OverviewPeriod;
}) {
  const [{ t, i18n }, overview] = await Promise.all([
    getTranslation({ ns: "dashboard" }),
    loadOverview(organizationId, period),
  ]);
  const locale = i18n.language;
  const paths = pathsConfig.dashboard.organization(slug);
  const href = (days: OverviewPeriod) => `${paths.analytics}?period=${days}`;

  const header = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">{t("analytics.heading")}</h1>
        <p className="text-muted-foreground text-sm">
          {t("analytics.description")}
        </p>
      </div>
      <PeriodSwitch
        label={t("home.periodLabel")}
        periods={ANALYTICS_PERIODS}
        period={period}
        href={href}
        periodLabel={(days) => t(`home.period.${days}`)}
      />
    </div>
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
          {hasConversations && (
            <div className="grid gap-6 lg:grid-cols-5">
              <TrendCard
                t={t}
                overview={overview}
                locale={locale}
                period={period}
              />
              <ChannelsCard t={t} overview={overview} locale={locale} />
            </div>
          )}
        </>
      )}
    </div>
  );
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
    <Card data-testid={testId}>
      <CardHeader className="gap-1 space-y-0">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-muted-foreground text-sm">{body}</p>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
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
      </CardContent>
    </Card>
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
  return (
    <section aria-labelledby="analytics-metrics">
      <h2 id="analytics-metrics" className="sr-only">
        {t("analytics.metrics.title")}
      </h2>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric
          label={t("home.metrics.conversations")}
          value={formatCount(totals.conversations, locale)}
          delta={delta("conversations")}
        />
        <Metric
          label={t("home.metrics.handedOff")}
          value={formatCount(totals.handedOff, locale)}
          delta={delta("handedOff")}
          note={
            handedOffShare &&
            t("home.metrics.share", { percent: handedOffShare })
          }
        />
        <Metric
          label={t("home.metrics.unanswered")}
          value={formatCount(totals.unanswered, locale)}
          delta={delta("unanswered")}
          note={
            unansweredShare &&
            t("home.metrics.unansweredShare", { percent: unansweredShare })
          }
        />
        <Metric
          label={t("analytics.metrics.csat")}
          value={
            formatShare(csat.up, ratings, locale) ??
            t("analytics.metrics.csatNone")
          }
          note={
            ratings > 0
              ? t("analytics.metrics.csatNote", {
                  up: formatCount(csat.up, locale),
                  down: formatCount(csat.down, locale),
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
}: {
  t: T;
  overview: Overview;
  locale: string;
  period: OverviewPeriod;
}) {
  const { series, totals } = overview;
  const first = series[0]?.date;
  const last = series.at(-1)?.date;
  return (
    <Card className="min-w-0 lg:col-span-3">
      <CardHeader className="gap-1 space-y-0">
        <h2 className="font-semibold">{t("analytics.chart.title")}</h2>
        <p className="text-muted-foreground text-sm">
          {t("analytics.chart.summary", {
            period: t(`home.period.${period}`),
            total: formatCount(totals.conversations, locale),
            handedOff: formatCount(totals.handedOff, locale),
          })}
        </p>
        {first && last && (
          <p className="text-muted-foreground text-xs">
            {t("home.periodRange", {
              from: formatDay(first, locale, "long"),
              to: formatDay(last, locale, "long"),
            })}
          </p>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ConversationsChart series={series} withHandoffs />
        <details className="text-sm">
          <summary className="text-muted-foreground hover:text-foreground cursor-pointer">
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
      <CardHeader className="gap-1 space-y-0">
        <h2 className="font-semibold">{t("analytics.channels.title")}</h2>
        <p className="text-muted-foreground text-sm">
          {t("analytics.channels.description")}
        </p>
      </CardHeader>
      <CardContent>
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
                className="flex flex-col gap-1"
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
