import { cookies } from "next/headers";

import { Button } from "@workspace/ui-web/button";
import { Card, CardContent, CardHeader } from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import { Progress } from "@workspace/ui-web/progress";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { PageHeader } from "~/modules/common/layout/dashboard/page-header";
import { isolate } from "~/modules/common/records/format";
import { TurboLink } from "~/modules/common/turbo-link";
import { formatRelativeTime } from "~/modules/inbox/lib/format";

import { formatCount, OVERVIEW_PERIODS } from "../lib/format";
import { setupComplete, setupSteps } from "../lib/setup";
import { isSetupHidden, setupHiddenCookie } from "../lib/setup-visibility";
import {
  loadOverview,
  Metric,
  metricDelta,
  OverviewError,
  PeriodSwitch,
} from "./overview-parts";
import { SetupHideButton, SetupVisibility } from "./setup-visibility";

import type { OverviewPeriod } from "../lib/format";
import type { SetupStep } from "../lib/setup";
import type { Overview, T } from "./overview-parts";

type Paths = ReturnType<typeof pathsConfig.dashboard.organization>;

interface SetupAction {
  href: string;
  label: string;
}

/**
 * The workspace Home (issue #291): what needs the team today. The setup
 * checklist until it is done (then one line), the "needs you" list and at
 * most three numbers that Analytics does not repeat; trends live on
 * Analytics.
 */
export async function HomeView({
  slug,
  organizationId,
  period,
}: {
  slug: string;
  organizationId: string;
  period: OverviewPeriod;
}) {
  const [{ t, i18n }, overview, session, cookieStore] = await Promise.all([
    getTranslation({ ns: "dashboard" }),
    loadOverview(organizationId, period),
    getSession(),
    cookies(),
  ]);
  const locale = i18n.language;
  const paths = pathsConfig.dashboard.organization(slug);

  if (!overview) {
    return (
      <OverviewError
        title={t("home.error.title")}
        description={t("home.error.description")}
        retry={t("home.error.retry")}
        href={`${paths.index}?period=${period}`}
      />
    );
  }

  const steps = setupSteps(overview.setup);
  const isSetupDone = setupComplete(steps);
  const hasAgent = overview.setup.agentCount > 0;
  const progress = t("home.setup.progress", {
    done: formatCount(steps.filter((step) => step.done).length, locale),
    total: formatCount(steps.length, locale),
  });
  const setupCookie = setupHiddenCookie(
    session?.user.id ?? "anonymous",
    organizationId,
  );

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        title={t("home.heading")}
        description={t("home.description")}
        actions={
          hasAgent && (
            <PeriodSwitch
              label={t("home.periodLabel")}
              periods={OVERVIEW_PERIODS}
              period={period}
              href={(days) => `${paths.index}?period=${days}`}
              periodLabel={(days) => t(`home.period.${days}`)}
            />
          )
        }
      />

      {isSetupDone && (
        <SetupDone
          label={t("home.setup.complete", {
            done: formatCount(steps.length, locale),
            total: formatCount(steps.length, locale),
          })}
          action={{
            href: paths.agents.index,
            label: t("home.setup.completeAction"),
          }}
        />
      )}

      {/* Setup and the "needs you" list share the row: no half-empty card. */}
      {(!isSetupDone || hasAgent) && (
        <div
          className={
            !isSetupDone && hasAgent
              ? "grid items-start gap-6 lg:grid-cols-2"
              : "grid gap-6"
          }
        >
          {!isSetupDone && (
            <SetupVisibility
              defaultHidden={isSetupHidden(cookieStore.get(setupCookie)?.value)}
              cookieName={setupCookie}
              title={t("home.setup.title")}
              progress={progress}
              showLabel={t("home.setup.show")}
            >
              <SetupCard
                t={t}
                steps={steps}
                setup={overview.setup}
                paths={paths}
                locale={locale}
              />
            </SetupVisibility>
          )}
          {hasAgent && (
            <AttentionCard
              t={t}
              overview={overview}
              paths={paths}
              locale={locale}
            />
          )}
        </div>
      )}

      {hasAgent && (
        <Metrics t={t} overview={overview} locale={locale} period={period} />
      )}
    </div>
  );
}

/** The finished checklist, collapsed to one line. */
function SetupDone({ label, action }: { label: string; action: SetupAction }) {
  return (
    <div
      data-testid="home-setup-done"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2"
    >
      <p className="flex items-center gap-2 text-sm">
        <Icons.Check aria-hidden className="text-primary size-4" />
        <span className="tabular-nums">{label}</span>
      </p>
      <Button
        size="sm"
        variant="ghost"
        nativeButton={false}
        render={<TurboLink href={action.href} />}
      >
        {action.label}
        <Icons.ArrowRight className="rtl:-scale-x-100" />
      </Button>
    </div>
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
  const name = isolate(agent?.name ?? "");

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
                    href: paths.agents.detail(agent.id),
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{t("home.setup.title")}</h2>
          <div className="flex items-center gap-2">
            <p className="text-muted-foreground text-sm tabular-nums">
              {t("home.setup.progress", {
                done: formatCount(done, locale),
                total: formatCount(steps.length, locale),
              })}
            </p>
            <SetupHideButton
              label={t("home.setup.hide")}
              description={t("home.setup.hideLabel")}
            />
          </div>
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

/**
 * At most three numbers, none repeated on Analytics (issue #291): leads and
 * appointment requests in the period, and this month's AI credits.
 */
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
  const { totals, previousTotals, aiReplyQuota } = overview;
  const delta = (key: "leads" | "appointments") =>
    metricDelta(t, totals[key], previousTotals[key], period, locale);
  // "No data yet" only when there were no conversations in either period: a
  // busy workspace with zero leads shows 0, which is a real result.
  const noData =
    totals.conversations === 0 && previousTotals.conversations === 0
      ? t("home.metrics.noData")
      : null;
  const quotaPercent =
    aiReplyQuota.limit > 0
      ? Math.min(
          100,
          Math.round((aiReplyQuota.used / aiReplyQuota.limit) * 100),
        )
      : 0;
  return (
    <section aria-labelledby="home-metrics" className="flex flex-col gap-3">
      <h2 id="home-metrics" className="sr-only">
        {t("home.metrics.title")}
      </h2>
      <dl
        data-testid="home-metrics"
        className="grid grid-cols-2 gap-3 md:grid-cols-3"
      >
        <Metric
          label={t("home.metrics.leads")}
          value={formatCount(totals.leads, locale)}
          delta={delta("leads")}
          empty={noData}
        />
        <Metric
          label={t("home.metrics.appointments")}
          value={formatCount(totals.appointments, locale)}
          delta={delta("appointments")}
          empty={noData}
        />
        <Metric
          label={t("home.metrics.aiReplies")}
          value={t("home.metrics.aiRepliesValue", {
            used: formatCount(aiReplyQuota.used, locale),
            limit: formatCount(aiReplyQuota.limit, locale),
          })}
          note={t("home.metrics.aiRepliesNote")}
        >
          <dd className="py-1">
            <Progress
              value={quotaPercent}
              aria-label={t("home.metrics.aiReplies")}
              className={
                quotaPercent >= 90
                  ? "[&_[data-slot=progress-indicator]]:bg-warning"
                  : undefined
              }
            />
          </dd>
        </Metric>
      </dl>
    </section>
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
  const {
    waiting,
    failedWhatsApp,
    failedSources,
    unanswered,
    newLeads,
    todayAppointments,
  } = overview.attention;
  const empty =
    waiting.count +
      failedWhatsApp.count +
      failedSources.count +
      unanswered.count +
      newLeads.count +
      todayAppointments.count ===
    0;
  const time = new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  });
  const more = (count: number, shown: number) =>
    count > shown ? (
      <li className="text-muted-foreground text-sm">
        {t("home.attention.more", { n: formatCount(count - shown, locale) })}
      </li>
    ) : null;

  return (
    <Card data-testid="home-needs-you">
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
          {todayAppointments.count > 0 && (
            <AttentionGroup
              title={t("home.attention.todayAppointments")}
              count={formatCount(todayAppointments.count, locale)}
            >
              {todayAppointments.items.map((item) => (
                <li key={item.id}>
                  {item.requestedAt && (
                    <time
                      dateTime={item.requestedAt}
                      className="text-muted-foreground tabular-nums"
                    >
                      {time.format(new Date(item.requestedAt))}
                    </time>
                  )}{" "}
                  <bdi>
                    {item.contactName ??
                      item.service ??
                      t("home.attention.appointment")}
                  </bdi>
                  {item.contactName && item.service && (
                    <span className="text-muted-foreground">
                      {" "}
                      · <bdi>{item.service}</bdi>
                    </span>
                  )}
                </li>
              ))}
              {more(todayAppointments.count, todayAppointments.items.length)}
              <li>
                <TurboLink href={paths.appointments} className="underline">
                  {t("home.attention.openAppointments")}
                </TurboLink>
              </li>
            </AttentionGroup>
          )}
          {newLeads.count > 0 && (
            <AttentionGroup
              title={t("home.attention.newLeads")}
              count={formatCount(newLeads.count, locale)}
            >
              {newLeads.items.map((item) => (
                <li key={item.id}>
                  <bdi>
                    {item.name ??
                      item.phone ??
                      item.email ??
                      t("home.attention.visitor")}
                  </bdi>
                </li>
              ))}
              {more(newLeads.count, newLeads.items.length)}
              <li>
                <TurboLink href={paths.leads} className="underline">
                  {t("home.attention.openLeads")}
                </TurboLink>
              </li>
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
          {unanswered.count > 0 && (
            <AttentionGroup
              title={t("home.attention.unanswered")}
              count={formatCount(unanswered.count, locale)}
            >
              {unanswered.items.map((item) => (
                <li key={item.id}>
                  <TurboLink
                    href={paths.agents.unanswered(item.agentId)}
                    className="hover:underline"
                  >
                    <bdi>{item.question}</bdi>
                  </TurboLink>{" "}
                  <span className="text-muted-foreground">
                    · <bdi>{item.agentName}</bdi>
                  </span>
                </li>
              ))}
              {more(unanswered.count, unanswered.items.length)}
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
