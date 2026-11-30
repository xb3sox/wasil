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
  CardTitle,
} from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import { Skeleton } from "@workspace/ui-web/skeleton";

import { pathsConfig } from "~/config/paths";
import { TurboLink } from "~/modules/common/turbo-link";
import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";

import { AgentOperationalPanel } from "./agent-operational-panel";

const overviewSchema = z.object({
  agent: z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    status: z.string(),
  }),
  latestVersion: z
    .object({
      versionNumber: z.number(),
      modelName: z.string(),
      temperature: z.number(),
      systemPrompt: z.string(),
      refusalPhrase: z.string(),
    })
    .nullable(),
});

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
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <CardTitle className="flex items-center gap-2">
            <Icons.BookOpen className="size-4" />
            {t("agents.knowledge")}
          </CardTitle>
          <CardDescription className="min-h-5">
            {sourcesQuery.isLoading
              ? null
              : sourcesQuery.isError
                ? t("agents.knowledgeLoadError")
                : sources.length === 0
                  ? t("agents.overviewKnowledgeEmpty")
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
    </Card>
  );
}

export function AgentOverviewView({ agentId }: { agentId: string }) {
  const { t } = useTranslation("dashboard");
  const { activeOrganization } = useActiveOrganization();
  const orgId = activeOrganization?.id ?? "";
  const orgSlug = activeOrganization?.slug ?? "";

  const query = useQuery({
    queryKey: ["agent", orgId, agentId],
    enabled: !!orgId && !!agentId,
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${orgId}/agents/${agentId}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to load agent details");
      return overviewSchema.parse(await res.json());
    },
  });

  if (!orgId || query.isLoading) {
    return <Skeleton className="h-48 w-full" />;
  }

  const data = query.data;
  if (!data) return null;
  const routes = pathsConfig.dashboard.organization(orgSlug).agents;

  return (
    <div className="flex flex-col gap-6">
      <KnowledgeCard
        orgId={orgId}
        agentId={agentId}
        href={`${routes.knowledge(agentId)}?add=website`}
      />
      <Card>
        <CardHeader>
          <CardTitle>{t("agents.overviewTitle")}</CardTitle>
          <CardDescription>
            {t("agents.overviewDescription", { slug: data.agent.slug })}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {data.latestVersion && (
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="text-muted-foreground text-xs font-medium">
                  {t("agents.modelLabel")}
                </p>
                <p className="text-sm font-medium">
                  {data.latestVersion.modelName}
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
                <p className="bg-muted mt-1 rounded p-3 text-sm">
                  {data.latestVersion.systemPrompt}
                </p>
              </div>
              <div className="md:col-span-2">
                <p className="text-muted-foreground text-xs font-medium">
                  {t("agents.refusalPhraseLabel")}
                </p>
                <p className="text-sm">{data.latestVersion.refusalPhrase}</p>
              </div>
            </div>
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
              render={<TurboLink href={routes.playground(agentId)} />}
            >
              {t("agents.playground")}
            </Button>
          </div>
          <AgentOperationalPanel agentId={agentId} />
        </CardContent>
      </Card>
    </div>
  );
}
