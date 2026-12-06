"use client";

import { useQuery } from "@tanstack/react-query";
import * as z from "zod";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import { Progress } from "@workspace/ui-web/progress";
import { Skeleton } from "@workspace/ui-web/skeleton";

import { pathsConfig } from "~/config/paths";
import { isolate } from "~/modules/common/records/format";
import { TurboLink } from "~/modules/common/turbo-link";
import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";

import { agentDetailQuery } from "../lib/agent-detail";
import { AgentEmptyState } from "./agent-empty-state";
import { AgentOperationalPanel } from "./agent-operational-panel";

const overviewSourcesSchema = z.object({
  sources: z.array(z.object({ id: z.string(), status: z.string() })),
});

/** Makes "where do I add more knowledge?" obvious right after creation. */
function KnowledgeCard({
  orgId,
  agentId,
  href,
}: {
  orgId: string;
  agentId: string;
  href: string;
}) {
  const { t } = useTranslation("dashboard");
  const sourcesQuery = useQuery({
    queryKey: ["sources", orgId, agentId, "overview"],
    enabled: !!orgId && !!agentId,
    queryFn: async () => {
      const res = await fetch(
        `/api/organizations/${orgId}/agents/${agentId}/sources`,
        { credentials: "include" },
      );
      if (!res.ok) throw new Error(`Failed to load sources (${res.status})`);
      return overviewSourcesSchema.parse(await res.json());
    },
  });

  const sources = sourcesQuery.data?.sources ?? [];
  const ready = sources.filter((source) => source.status === "ready").length;

  return (
    <Card className="border-primary/20">
      <CardHeader className="gap-4 space-y-0 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="flex flex-col gap-1.5">
          <h2 className="flex items-center gap-2 font-semibold">
            <Icons.BookOpen className="size-4" />
            {t("agents.knowledge")}
          </h2>
          <CardDescription>
            {sourcesQuery.isLoading
              ? null
              : sourcesQuery.isError
                ? t("agents.knowledgeLoadError")
                : sources.length === 0
                  ? t("agents.overviewKnowledgeEmpty")
                  : ready === 0
                    ? t("agents.overviewKnowledgePending")
                    : t("agents.overviewKnowledgeCount", {
                        total: sources.length,
                        ready,
                      })}
          </CardDescription>
        </div>
        <Button
          variant={sources.length === 0 ? "default" : "outline"}
          nativeButton={false}
          render={<TurboLink href={href} />}
        >
          <Icons.Plus />
          {t("agents.addSources")}
        </Button>
      </CardHeader>
      {sources.length > 0 && !sourcesQuery.isError && (
        <CardContent className="px-4 pb-4 sm:px-5 sm:pb-5">
          <Progress
            aria-label={t("agents.knowledgeReadiness")}
            value={(ready / sources.length) * 100}
          />
        </CardContent>
      )}
    </Card>
  );
}

export function AgentOverviewView({ agentId }: { agentId: string }) {
  const { t } = useTranslation("dashboard");
  const { activeOrganization } = useActiveOrganization();
  const orgId = activeOrganization?.id ?? "";
  const orgSlug = activeOrganization?.slug ?? "";

  const query = useQuery(agentDetailQuery(orgId, agentId));

  if (!orgId || query.isLoading) {
    return <Skeleton className="h-48 w-full" />;
  }

  const data = query.data;
  if (!data)
    return (
      <AgentEmptyState
        icon={<Icons.TriangleAlert />}
        title={t("agents.loadError")}
      >
        <Button variant="outline" onClick={() => void query.refetch()}>
          {t("agents.retry")}
        </Button>
      </AgentEmptyState>
    );
  const routes = pathsConfig.dashboard.organization(orgSlug).agents;

  return (
    <div className="flex flex-col gap-6">
      <KnowledgeCard
        orgId={orgId}
        agentId={agentId}
        href={`${routes.knowledge(agentId)}?add=website`}
      />
      <AgentOperationalPanel agentId={agentId} />
      <Card>
        <CardHeader className="gap-1 space-y-0 p-4 sm:p-5">
          <h2 className="font-semibold">{t("agents.overviewTitle")}</h2>
          <CardDescription>
            {t("agents.overviewDescription", {
              slug: isolate(data.agent.slug),
            })}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 px-4 pb-4 sm:px-5 sm:pb-5">
          {data.latestVersion ? (
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="text-muted-foreground text-xs font-medium">
                  {t("agents.modelLabel")}
                </p>
                <p className="text-sm font-medium">
                  <bdi translate="no">{data.latestVersion.modelName}</bdi>
                </p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs font-medium">
                  {t("agents.temperatureLabel")}
                </p>
                <p className="text-sm font-medium">
                  {data.latestVersion.temperature}
                </p>
              </div>
              <div className="md:col-span-2">
                <p className="text-muted-foreground text-xs font-medium">
                  {t("agents.promptLabel")}
                </p>
                <p dir="auto" className="bg-muted mt-1 rounded p-3 text-sm">
                  {data.latestVersion.systemPrompt}
                </p>
              </div>
              <div className="md:col-span-2">
                <p className="text-muted-foreground text-xs font-medium">
                  {t("agents.refusalPhraseLabel")}
                </p>
                <p dir="auto" className="text-sm">
                  {data.latestVersion.refusalPhrase}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">
              {t("home.metrics.noData")}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              nativeButton={false}
              render={<TurboLink href={routes.knowledge(agentId)} />}
            >
              {t("agents.knowledge")}
            </Button>
            <Button
              nativeButton={false}
              render={<TurboLink href={routes.detail(agentId)} />}
            >
              {t("agents.tabs.test")}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
