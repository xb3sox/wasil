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
  CardTitle,
} from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import { Skeleton } from "@workspace/ui-web/skeleton";

import { pathsConfig } from "~/config/paths";
import { TurboLink } from "~/modules/common/turbo-link";
import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";

const agentRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  currentReleaseId: z.string().nullable(),
  createdAt: z.string(),
});

const agentsListSchema = z.object({
  agents: z.array(agentRecordSchema),
});

export function AgentsView() {
  const { t } = useTranslation("dashboard");
  const { activeOrganization } = useActiveOrganization();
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

  if (!orgId || agentsQuery.isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (agentsQuery.isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("agents.loadError")}</CardTitle>
          <CardDescription>
            {agentsQuery.error instanceof Error
              ? agentsQuery.error.message
              : "Error"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={() => void agentsQuery.refetch()}>
            {t("agents.retry")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  const agents = agentsQuery.data?.agents ?? [];
  const newAgentHref = pathsConfig.dashboard.organization(orgSlug).agents.new;

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold">{t("agents.listTitle")}</h1>
          <p className="text-muted-foreground text-sm">
            {t("agents.listDescription", {
              name: activeOrganization?.name ?? "",
            })}
          </p>
        </div>
        {agents.length > 0 && (
          <Button
            nativeButton={false}
            render={<TurboLink href={newAgentHref} />}
          >
            <Icons.Plus />
            {t("agents.newAgent")}
          </Button>
        )}
      </div>

      {agents.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("agents.emptyTitle")}</CardTitle>
            <CardDescription>{t("agents.emptyDescription")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              nativeButton={false}
              render={<TurboLink href={newAgentHref} />}
            >
              <Icons.Plus />
              {t("agents.newAgent")}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {agents.map((item) => (
            <Card key={item.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Icons.Brain className="size-4" />
                    <TurboLink
                      href={pathsConfig.dashboard
                        .organization(orgSlug)
                        .agents.detail(item.id)}
                      className="hover:underline"
                    >
                      <bdi>{item.name}</bdi>
                    </TurboLink>
                  </CardTitle>
                  <CardDescription>{item.slug}</CardDescription>
                </div>
                <Badge
                  variant={item.status === "active" ? "default" : "secondary"}
                >
                  {item.status}
                </Badge>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  nativeButton={false}
                  render={
                    <TurboLink
                      href={pathsConfig.dashboard
                        .organization(orgSlug)
                        .agents.knowledge(item.id)}
                    />
                  }
                >
                  {t("agents.knowledge")}
                </Button>
                <Button
                  size="sm"
                  nativeButton={false}
                  render={
                    <TurboLink
                      href={pathsConfig.dashboard
                        .organization(orgSlug)
                        .agents.playground(item.id)}
                    />
                  }
                >
                  {t("agents.playground")}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
