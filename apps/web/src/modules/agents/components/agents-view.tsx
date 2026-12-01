"use client";

import { useQuery } from "@tanstack/react-query";
import * as z from "zod";

import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import { Skeleton } from "@workspace/ui-web/skeleton";

import { pathsConfig } from "~/config/paths";
import { channels } from "~/modules/channels/lib/api";
import { canGoLive, canManageChannels } from "~/modules/channels/lib/state";
import { TurboLink } from "~/modules/common/turbo-link";
import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";

import { widgetActivityQuery } from "../lib/widget-activity";
import { AgentEmptyState } from "./agent-empty-state";
import { AgentStatus } from "./agent-status";

const agentRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  currentReleaseId: z.string().nullable(),
  updatedAt: z.iso.datetime().nullish(),
});

const agentsListSchema = z.object({
  agents: z.array(agentRecordSchema),
});

export function AgentsView() {
  const { t, i18n } = useTranslation("dashboard");
  const { activeOrganization, activeMember } = useActiveOrganization();
  const orgId = activeOrganization?.id ?? "";
  const orgSlug = activeOrganization?.slug ?? "";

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

  return (
    <div className="flex w-full flex-col gap-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-2xl font-semibold sm:text-3xl">
            {t("agents.listTitle")}
          </h1>
          <p className="text-muted-foreground text-sm">
            {t("agents.listDescription", {
              name: activeOrganization?.name ?? "",
            })}
          </p>
        </div>
        {agents.length > 0 && (
          <Button nativeButton={false} render={<TurboLink href={routes.new} />}>
            <Icons.Plus />
            {t("agents.newAgent")}
          </Button>
        )}
      </header>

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
        <div className="grid gap-4 md:grid-cols-2">
          {agents.map((item) => {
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
              <Card key={item.id} className="flex min-w-0 flex-col">
                <CardHeader className="flex-row items-start gap-3 space-y-0 p-4 sm:p-5">
                  <span className="bg-accent text-accent-foreground grid size-10 shrink-0 place-items-center rounded-lg">
                    <Icons.Brain aria-hidden className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-semibold">
                      <TurboLink
                        href={routes.detail(item.id)}
                        className="hover:text-primary inline-flex min-h-6 min-w-6 items-center break-all hover:underline"
                      >
                        <bdi>{item.name}</bdi>
                      </TurboLink>
                    </h2>
                    <CardDescription className="break-words">
                      <bdi>{item.description || item.slug}</bdi>
                    </CardDescription>
                  </div>
                  <AgentStatus status={item.status} />
                </CardHeader>
                <CardContent className="mt-auto flex flex-col gap-4 px-4 pb-4 sm:px-5 sm:pb-5">
                  <dl className="flex flex-wrap gap-x-6 gap-y-2 border-t pt-3 text-sm">
                    <div>
                      <dt className="text-muted-foreground text-xs">
                        {t("channels.agentTab.nav")}
                      </dt>
                      <dd className="mt-1 flex flex-wrap gap-1">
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
                      </dd>
                    </div>
                    {item.currentReleaseId ? (
                      <AgentWidgetActivity
                        orgId={orgId}
                        agentId={item.id}
                        dateFormat={dateFormat}
                      />
                    ) : (
                      <div>
                        <dt className="text-muted-foreground text-xs">
                          {t("agents.lastUpdated")}
                        </dt>
                        <dd className="mt-1 text-xs tabular-nums">
                          {item.updatedAt ? (
                            <time dateTime={item.updatedAt}>
                              {dateFormat.format(new Date(item.updatedAt))}
                            </time>
                          ) : (
                            t("home.metrics.noData")
                          )}
                        </dd>
                      </div>
                    )}
                  </dl>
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
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function AgentWidgetActivity({
  orgId,
  agentId,
  dateFormat,
}: {
  orgId: string;
  agentId: string;
  dateFormat: Intl.DateTimeFormat;
}) {
  const { t } = useTranslation("dashboard");
  const query = useQuery(widgetActivityQuery(orgId, agentId));
  const last = query.data?.lastConversationAt;

  return (
    <div>
      <dt className="text-muted-foreground text-xs">
        {t("agents.lastWidgetActivity")}
      </dt>
      <dd className="mt-1 text-xs tabular-nums">
        {query.isPending ? (
          <Skeleton aria-busy="true" className="h-4 w-20" />
        ) : query.isError ? (
          t("agents.activityUnavailable")
        ) : last ? (
          <time dateTime={last}>{dateFormat.format(new Date(last))}</time>
        ) : (
          t("home.metrics.noData")
        )}
      </dd>
    </div>
  );
}
