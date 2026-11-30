import { Button } from "@workspace/ui-web/button";
import { Card, CardContent, CardHeader } from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { api } from "~/lib/api/server";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";
import { formatRelativeTime } from "~/modules/inbox/lib/format";

import {
  formatCount,
  formatDay,
  formatShare,
  OVERVIEW_PERIODS,
  summarizeSeries,
} from "../lib/format";
import { setupComplete, setupSteps } from "../lib/setup";
import { ConversationsChart } from "./conversations-chart-lazy";

import type { OverviewPeriod } from "../lib/format";
import type { SetupStep } from "../lib/setup";
import type { InferResponseType } from "hono/client";

type Overview = InferResponseType<
  (typeof api.organizations)[":id"]["overview"]["$get"],
  200
>;
type Paths = ReturnType<typeof pathsConfig.dashboard.organization>;
type T = Awaited<ReturnType<typeof getTranslation<"dashboard">>>["t"];

interface SetupAction {
  href: string;
  label: string;
}

async function loadOverview(organizationId: string, period: OverviewPeriod) {
  try {
    const res = await api.organizations[":id"].overview.$get({
      param: { id: organizationId },
      query: { days: String(period) },
    });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** The workspace Home: setup until the agent is live, then real numbers. */
export async function HomeView({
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

  if (!overview) {
    return (
      <Card role="alert">
        <CardHeader>
          <h2 className="font-semibold">{t("home.error.title")}</h2>
          <p className="text-muted-foreground text-sm">
            {t("home.error.description")}
          </p>
        </CardHeader>
        <CardContent>
          <Button
            variant="outline"
            nativeButton={false}
            render={<TurboLink href={`${paths.index}?period=${period}`} />}
          >
            <Icons.RotateCcw />
            {t("home.error.retry")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  const steps = setupSteps(overview.setup);
  const hasAgent = overview.setup.agentCount > 0;

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold">{t("home.heading")}</h1>
          <p className="text-muted-foreground text-sm">
            {t("home.description")}
          </p>
        </div>
        {hasAgent && <PeriodSwitch t={t} paths={paths} period={period} />}
      </div>

      {!setupComplete(steps) && (
        <SetupCard
          t={t}
          steps={steps}
          setup={overview.setup}
          paths={paths}
          locale={locale}
        />
      )}

      {hasAgent && (
        <>
          <Metrics t={t} overview={overview} locale={locale} />
          <div className="grid gap-6 lg:grid-cols-5">
            <ChartCard
              t={t}
              overview={overview}
              locale={locale}
              period={period}
            />
            <AttentionCard
              t={t}
              overview={overview}
              paths={paths}
              locale={locale}
            />
          </div>
        </>
      )}
    </div>
  );
}

function PeriodSwitch({
  t,
  paths,
  period,
}: {
  t: T;
  paths: Paths;
  period: OverviewPeriod;
}) {
  return (
    <nav aria-label={t("home.periodLabel")}>
      <ul className="bg-muted inline-flex gap-1 rounded-lg p-1">
        {OVERVIEW_PERIODS.map((days) => {
          const current = days === period;
          return (
            <li key={days}>
              <TurboLink
                href={`${paths.index}?period=${days}`}
                aria-current={current ? "page" : undefined}
                className={
                  current
                    ? "bg-background text-foreground inline-flex min-h-9 items-center rounded-md px-3 text-sm font-medium shadow-xs"
                    : "text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex min-h-9 items-center rounded-md px-3 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none"
                }
              >
                {t(`home.period.${days}`)}
              </TurboLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function SetupCard({
  t,
  steps,
  setup,
  paths,
  locale,
}: {
  t: T;
  steps: SetupStep[];
  setup: Overview["setup"];
  paths: Paths;
  locale: string;
}) {
  const done = steps.filter((step) => step.done).length;
  const agent = setup.agent;
  const name = agent?.name ?? "";

  const copy = (
    step: SetupStep,
  ): { title: string; body: string; actions: SetupAction[] } => {
    switch (step.id) {
      case "create":
        return {
          title: t("home.setup.create.title"),
          body: step.done
            ? t("home.setup.create.done", { name })
            : t("home.setup.create.todo"),
          actions: step.done
            ? []
            : [
                {
                  href: paths.agents.new,
                  label: t("home.setup.create.action"),
                },
              ],
        };
      case "knowledge":
        return {
          title: t("home.setup.knowledge.title"),
          body:
            step.state === "todo"
              ? t("home.setup.knowledge.todo")
              : step.state === "needs-knowledge"
                ? t("home.setup.knowledge.needsKnowledge", { name })
                : step.state === "processing"
                  ? t("home.setup.knowledge.processing", { name })
                  : t("home.setup.knowledge.done", { name }),
          actions:
            step.state === "needs-knowledge" && agent
              ? [
                  {
                    href: paths.agents.knowledge(agent.id),
                    label: t("home.setup.knowledge.action"),
                  },
                ]
              : [],
        };
      case "preview":
        return {
          title: t("home.setup.preview.title"),
          body: step.done
            ? t("home.setup.preview.done")
            : t("home.setup.preview.todo"),
          actions:
            !step.done && agent
              ? [
                  {
                    href: paths.agents.playground(agent.id),
                    label: t("home.setup.preview.action"),
                  },
                ]
              : [],
        };
      case "live":
        return {
          title: t("home.setup.live.title"),
          body:
            step.state === "done"
              ? setup.widgetSeenAt
                ? t("home.setup.live.done", {
                    when: formatRelativeTime(setup.widgetSeenAt, locale),
                  })
                : t("home.setup.live.doneWhatsApp")
              : step.state === "waiting"
                ? t("home.setup.live.waiting")
                : t("home.setup.live.todo"),
          actions:
            step.state === "waiting" && agent
              ? [
                  {
                    href: paths.agents.deploy(agent.id),
                    label: t("home.setup.live.embedAction"),
                  },
                  {
                    href: paths.agents.channels(agent.id),
                    label: t("home.setup.live.whatsappAction"),
                  },
                ]
              : step.state === "todo" && agent
                ? [
                    {
                      href: `${paths.agents.new}?step=live&agent=${agent.id}`,
                      label: t("home.setup.live.action"),
                    },
                  ]
                : [],
        };
    }
  };

  // The first unfinished step gets the primary button.
  const next = steps.find((step) => !step.done)?.id;

  return (
    <Card data-testid="home-setup">
      <CardHeader className="gap-1 space-y-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">{t("home.setup.title")}</h2>
          <p className="text-muted-foreground text-sm tabular-nums">
            {t("home.setup.progress", {
              done: formatCount(done, locale),
              total: formatCount(steps.length, locale),
            })}
          </p>
        </div>
        <p className="text-muted-foreground text-sm">
          {t("home.setup.description")}
        </p>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col gap-4">
          {steps.map((step, index) => {
            const { title, body, actions } = copy(step);
            return (
              <li
                key={step.id}
                data-step={step.id}
                data-done={step.done}
                data-state={step.state}
                className="flex gap-3"
              >
                <span
                  aria-hidden
                  className={
                    step.done
                      ? "bg-primary text-primary-foreground flex size-7 flex-none items-center justify-center rounded-full"
                      : "text-muted-foreground flex size-7 flex-none items-center justify-center rounded-full border text-sm font-medium tabular-nums"
                  }
                >
                  {step.done ? (
                    <Icons.Check className="size-4" />
                  ) : (
                    formatCount(index + 1, locale)
                  )}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <h3 className="text-sm font-medium">
                    {title}
                    <span className="sr-only">
                      {" "}
                      (
                      {step.done
                        ? t("home.setup.done")
                        : t("home.setup.notDone")}
                      )
                    </span>
                  </h3>
                  <p className="text-muted-foreground text-sm">{body}</p>
                  {actions.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {actions.map((action, actionIndex) => (
                        <Button
                          key={action.href}
                          size="sm"
                          variant={
                            step.id === next && actionIndex === 0
                              ? "default"
                              : "outline"
                          }
                          nativeButton={false}
                          render={<TurboLink href={action.href} />}
                        >
                          {action.label}
                          <Icons.ArrowRight className="rtl:-scale-x-100" />
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}

function Metric({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string | null;
}) {
  return (
    <Card className="flex flex-col gap-1 p-4">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
      {note && <dd className="text-muted-foreground text-xs">{note}</dd>}
    </Card>
  );
}

function Metrics({
  t,
  overview,
  locale,
}: {
  t: T;
  overview: Overview;
  locale: string;
}) {
  const { totals, aiReplyQuota } = overview;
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
  return (
    <section aria-labelledby="home-metrics" className="flex flex-col gap-3">
      <h2 id="home-metrics" className="sr-only">
        {t("home.metrics.title")}
      </h2>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Metric
          label={t("home.metrics.conversations")}
          value={formatCount(totals.conversations, locale)}
          note={t("home.metrics.conversationsNote")}
        />
        <Metric
          label={t("home.metrics.handedOff")}
          value={formatCount(totals.handedOff, locale)}
          note={
            handedOffShare &&
            t("home.metrics.share", { percent: handedOffShare })
          }
        />
        <Metric
          label={t("home.metrics.unanswered")}
          value={formatCount(totals.unanswered, locale)}
          note={
            unansweredShare &&
            t("home.metrics.unansweredShare", { percent: unansweredShare })
          }
        />
        <Metric
          label={t("home.metrics.leads")}
          value={formatCount(totals.leads, locale)}
        />
        <Metric
          label={t("home.metrics.appointments")}
          value={formatCount(totals.appointments, locale)}
        />
        <Metric
          label={t("home.metrics.aiReplies")}
          value={t("home.metrics.aiRepliesValue", {
            used: formatCount(aiReplyQuota.used, locale),
            limit: formatCount(aiReplyQuota.limit, locale),
          })}
          note={t("home.metrics.aiRepliesNote")}
        />
      </dl>
    </section>
  );
}

function ChartCard({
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
  const { total, busiest } = summarizeSeries(overview.series);
  const periodLabel = t(`home.period.${period}`);
  const first = overview.series[0]?.date;
  const last = overview.series.at(-1)?.date;
  return (
    <Card className="lg:col-span-3">
      <CardHeader className="gap-1 space-y-0">
        <h2 className="font-semibold">{t("home.chart.title")}</h2>
        <p className="text-muted-foreground text-sm">
          {busiest
            ? t("home.chart.summary", {
                period: periodLabel,
                total: formatCount(total, locale),
                day: formatDay(busiest.date, locale, "long"),
                count: formatCount(busiest.conversations, locale),
              })
            : t("home.chart.summaryEmpty", { period: periodLabel })}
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
      {total > 0 && (
        <CardContent className="flex flex-col gap-3">
          <ConversationsChart series={overview.series} />
          <details className="text-sm">
            <summary className="text-muted-foreground hover:text-foreground cursor-pointer">
              {t("home.chart.showTable")}
            </summary>
            <table className="mt-2 w-full text-sm">
              <caption className="sr-only">{t("home.chart.title")}</caption>
              <thead>
                <tr className="text-muted-foreground border-b">
                  <th scope="col" className="py-1 text-start font-medium">
                    {t("home.chart.date")}
                  </th>
                  <th scope="col" className="py-1 text-end font-medium">
                    {t("home.chart.conversations")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {overview.series.map((point) => (
                  <tr key={point.date} className="border-b last:border-0">
                    <td className="py-1">
                      {formatDay(point.date, locale, "long")}
                    </td>
                    <td className="py-1 text-end tabular-nums">
                      {formatCount(point.conversations, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </CardContent>
      )}
    </Card>
  );
}

function AttentionCard({
  t,
  overview,
  paths,
  locale,
}: {
  t: T;
  overview: Overview;
  paths: Paths;
  locale: string;
}) {
  const { waiting, failedWhatsApp, failedSources } = overview.attention;
  const empty =
    waiting.count + failedWhatsApp.count + failedSources.count === 0;
  const more = (count: number, shown: number) =>
    count > shown ? (
      <li className="text-muted-foreground text-sm">
        {t("home.attention.more", { n: formatCount(count - shown, locale) })}
      </li>
    ) : null;

  return (
    <Card className="lg:col-span-2">
      <CardHeader className="gap-1 space-y-0">
        <h2 className="font-semibold">{t("home.attention.title")}</h2>
        {empty && (
          <p className="text-muted-foreground text-sm">
            {t("home.attention.empty")}
          </p>
        )}
      </CardHeader>
      {!empty && (
        <CardContent className="flex flex-col gap-5">
          {waiting.count > 0 && (
            <AttentionGroup
              title={t("home.attention.waiting")}
              count={formatCount(waiting.count, locale)}
            >
              {waiting.items.map((item) => (
                <li key={item.id}>
                  <TurboLink
                    href={paths.inbox.conversation(item.id)}
                    className="hover:underline"
                  >
                    <bdi>
                      {item.contactName ??
                        item.title ??
                        t("home.attention.visitor")}
                    </bdi>
                  </TurboLink>
                </li>
              ))}
              {more(waiting.count, waiting.items.length)}
            </AttentionGroup>
          )}
          {failedWhatsApp.count > 0 && (
            <AttentionGroup
              title={t("home.attention.failedWhatsApp")}
              count={formatCount(failedWhatsApp.count, locale)}
            >
              {failedWhatsApp.items.map((item) => (
                <li key={item.messageId}>
                  <TurboLink
                    href={paths.inbox.conversation(item.conversationId)}
                    className="hover:underline"
                  >
                    <bdi>{item.contactName ?? t("home.attention.visitor")}</bdi>
                  </TurboLink>
                </li>
              ))}
              {more(failedWhatsApp.count, failedWhatsApp.items.length)}
            </AttentionGroup>
          )}
          {failedSources.count > 0 && (
            <AttentionGroup
              title={t("home.attention.failedSources")}
              count={formatCount(failedSources.count, locale)}
            >
              {failedSources.items.map((item) => (
                <li key={item.id}>
                  <TurboLink
                    href={paths.agents.knowledge(item.agentId)}
                    className="hover:underline"
                  >
                    <bdi>{item.name}</bdi>
                  </TurboLink>{" "}
                  <span className="text-muted-foreground">
                    · <bdi>{item.agentName}</bdi>
                  </span>
                </li>
              ))}
              {more(failedSources.count, failedSources.items.length)}
            </AttentionGroup>
          )}
          {waiting.count > 0 && (
            <div>
              <Button
                size="sm"
                variant="outline"
                nativeButton={false}
                render={<TurboLink href={paths.inbox.index} />}
              >
                <Icons.Inbox />
                {t("home.attention.openInbox")}
              </Button>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}

function AttentionGroup({
  title,
  count,
  children,
}: {
  title: string;
  count: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <Icons.AlertTriangle aria-hidden className="text-warning size-4" />
        {title}
        <span className="bg-muted rounded-full px-2 text-xs tabular-nums">
          {count}
        </span>
      </h3>
      <ul className="flex flex-col gap-1 text-sm">{children}</ul>
    </section>
  );
}
