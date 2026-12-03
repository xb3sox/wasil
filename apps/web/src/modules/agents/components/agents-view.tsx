"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import * as z from "zod";

import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import { Card } from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import { Skeleton } from "@workspace/ui-web/skeleton";

import { pathsConfig } from "~/config/paths";
import { channels } from "~/modules/channels/lib/api";
import { canGoLive, canManageChannels } from "~/modules/channels/lib/state";
import {
  FilterChip,
  FilterDate,
} from "~/modules/common/layout/dashboard/filter-bar";
import { PageHeader } from "~/modules/common/layout/dashboard/page-header";
import { TurboLink } from "~/modules/common/turbo-link";
import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";

import { AgentEmptyState } from "./agent-empty-state";
import { AgentStatus } from "./agent-status";

const agentStatsSchema = z.object({
  conversations: z.number(),
  /** 0–100, null when the agent has no conversations yet. */
  answerRate: z.number().nullable(),
  lastActivityAt: z.iso.datetime().nullable(),
});

const agentRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  currentReleaseId: z.string().nullable(),
  updatedAt: z.iso.datetime().nullish(),
  stats: agentStatsSchema.nullish(),
});

const agentsListSchema = z.object({
  agents: z.array(agentRecordSchema),
});

type AgentStatusFilter = "all" | "active" | "draft";

export function AgentsView() {
  const { t, i18n } = useTranslation("dashboard");
  const { activeOrganization, activeMember } = useActiveOrganization();
  const orgId = activeOrganization?.id ?? "";
  const orgSlug = activeOrganization?.slug ?? "";
  const [statusFilter, setStatusFilter] = useState<AgentStatusFilter>("all");
  const [sinceDate, setSinceDate] = useState<Date | null>(null);

  const agentsQuery = useQuery({
    queryKey: ["agents", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${orgId}/agents`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(`Failed to load agents (${res.status})`);
      return agentsListSchema.parse(await res.json());
    },
  });

  const agents = agentsQuery.data?.agents ?? [];
  const routes = pathsConfig.dashboard.organization(orgSlug).agents;
  const connections = useQuery({
    ...channels.queries.connections(orgId),
    enabled:
      !!orgId && agents.length > 0 && canManageChannels(activeMember?.role),
  });
  const dateFormat = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium",
    timeZone: "UTC",
  });

  const visibleAgents = useMemo(
    () =>
      agents.filter((item) => {
        if (statusFilter !== "all" && item.status !== statusFilter) {
          return false;
        }
        if (sinceDate && item.stats?.lastActivityAt) {
          return new Date(item.stats.lastActivityAt) >= sinceDate;
        }
        return true;
      }),
    [agents, statusFilter, sinceDate],
  );

  const activeCount = agents.filter((a) => a.status === "active").length;
  const draftCount = agents.length - activeCount;

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        title={t("agents.listTitle")}
        description={t("agents.listDescription", {
          name: activeOrganization?.name ?? "",
        })}
        action={
          agents.length > 0 ? (
            <Button
              nativeButton={false}
              render={<TurboLink href={routes.new} />}
            >
              <Icons.Plus />
              {t("agents.newAgent")}
            </Button>
          ) : undefined
        }
      />

      {!orgId || agentsQuery.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : agentsQuery.isError ? (
        <AgentEmptyState
          icon={<Icons.TriangleAlert />}
          title={t("agents.loadError")}
        >
          <Button variant="outline" onClick={() => void agentsQuery.refetch()}>
            {t("agents.retry")}
          </Button>
        </AgentEmptyState>
      ) : agents.length === 0 ? (
        <AgentEmptyState
          icon={<Icons.Brain />}
          title={t("agents.emptyTitle")}
          description={t("agents.emptyDescription")}
        >
          <Button nativeButton={false} render={<TurboLink href={routes.new} />}>
            <Icons.Plus />
            {t("agents.newAgent")}
          </Button>
        </AgentEmptyState>
      ) : (
        <>
          {/* Filter bar (#287): scrollable status chips + a localized date
              picker. Native mm/dd/yyyy inputs are banned. */}
          <div
            role="toolbar"
            aria-label={t("agents.filters.label")}
            className="no-scrollbar -mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1"
          >
            <FilterChip
              active={statusFilter === "all"}
              onClick={() => setStatusFilter("all")}
            >
              {t("agents.filters.all", { count: agents.length })}
            </FilterChip>
            <FilterChip
              active={statusFilter === "active"}
              onClick={() => setStatusFilter("active")}
            >
              {t("agents.filters.active", { count: activeCount })}
            </FilterChip>
            <FilterChip
              active={statusFilter === "draft"}
              onClick={() => setStatusFilter("draft")}
            >
              {t("agents.filters.draft", { count: draftCount })}
            </FilterChip>
            <span
              aria-hidden
              className="bg-border ms-auto me-1 hidden h-5 w-px shrink-0 md:block"
            />
            <FilterDate
              label={t("agents.filters.sinceLabel")}
              value={sinceDate}
              onChange={setSinceDate}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {visibleAgents.map((item) => {
              const hasHostedChat =
                item.status === "active" && !!item.currentReleaseId;
              const hasWhatsApp =
                canManageChannels(activeMember?.role) &&
                connections.data?.connections.some(
                  (connection) =>
                    connection.agentId === item.id &&
                    connection.status === "connected" &&
                    !connection.sandbox &&
                    canGoLive(connection),
                );
              return (
                <Card
                  key={item.id}
                  className="flex min-w-0 flex-col p-4 sm:p-5"
                >
                  <div className="flex items-start gap-3">
                    <span className="bg-accent text-accent-foreground grid size-10 shrink-0 place-items-center rounded-lg">
                      <Icons.Brain aria-hidden className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-semibold">
                          <TurboLink
                            href={routes.detail(item.id)}
                            className="hover:text-primary inline-flex min-h-6 min-w-6 items-center break-all hover:underline"
                          >
                            <bdi>{item.name}</bdi>
                          </TurboLink>
                        </h2>
                        <AgentStatus status={item.status} />
                      </div>
                      <p className="text-muted-foreground mt-0.5 line-clamp-2 text-sm">
                        <bdi>{item.description || item.slug}</bdi>
                      </p>
                    </div>
                  </div>

                  {/* The flat surface (weight 2) inside the raised card:
                      per-agent stats, tabular, one row. */}
                  <dl className="bg-muted/50 mt-4 grid grid-cols-3 gap-2 rounded-md px-3 py-2.5">
                    <div>
                      <dt className="text-muted-foreground text-2xs">
                        {t("agents.stats.conversations")}
                      </dt>
                      <dd className="mt-0.5 text-sm font-medium tabular-nums">
                        {item.stats?.conversations ?? 0}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground text-2xs">
                        {t("agents.stats.answerRate")}
                      </dt>
                      <dd className="mt-0.5 text-sm font-medium tabular-nums">
                        {item.stats?.answerRate == null
                          ? t("home.metrics.noData")
                          : `${item.stats.answerRate}%`}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground text-2xs">
                        {t("agents.stats.lastActivity")}
                      </dt>
                      <dd className="mt-0.5 text-sm font-medium tabular-nums">
                        {item.stats?.lastActivityAt ? (
                          <time dateTime={item.stats.lastActivityAt}>
                            {dateFormat.format(
                              new Date(item.stats.lastActivityAt),
                            )}
                          </time>
                        ) : (
                          t("home.metrics.noData")
                        )}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-4 flex flex-1 flex-col justify-end gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="sr-only">
                        {t("channels.agentTab.nav")}:
                      </span>
                      {hasHostedChat && (
                        <Badge variant="secondary">
                          {t("agents.hostedChatChannel")}
                        </Badge>
                      )}
                      {hasWhatsApp && (
                        <Badge variant="secondary">
                          {t("channels.whatsapp.title")}
                        </Badge>
                      )}
                      {!hasHostedChat && !hasWhatsApp && (
                        <span className="text-muted-foreground text-xs">
                          {t("agents.noChannelData")}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        nativeButton={false}
                        render={<TurboLink href={routes.knowledge(item.id)} />}
                      >
                        {t("agents.knowledge")}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        nativeButton={false}
                        render={<TurboLink href={routes.playground(item.id)} />}
                      >
                        {t("agents.playground")}
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          {visibleAgents.length === 0 && (
            <AgentEmptyState
              icon={<Icons.Search />}
              title={t("agents.filters.noResults")}
            >
              <Button
                variant="outline"
                onClick={() => {
                  setStatusFilter("all");
                  setSinceDate(null);
                }}
              >
                {t("agents.filters.clear")}
              </Button>
            </AgentEmptyState>
          )}
        </>
      )}
    </div>
  );
}
