"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as z from "zod";

import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import { toast } from "@workspace/ui-web/toast";

import { pathsConfig } from "~/config/paths";
import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";

const agentDetailSchema = z.object({
  agent: z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    status: z.string(),
    currentReleaseId: z.string().nullable(),
  }),
});

const apiErrorSchema = z.object({
  message: z.string().optional(),
});

const AGENT_STATUSES = ["draft", "active", "paused", "archived"] as const;

const isAgentStatus = (
  status: string,
): status is (typeof AGENT_STATUSES)[number] =>
  (AGENT_STATUSES as readonly string[]).includes(status);

export function AgentNav({ agentId }: { agentId: string }) {
  const { t } = useTranslation("dashboard");
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { activeOrganization } = useActiveOrganization();
  const orgId = activeOrganization?.id ?? "";
  const orgSlug = activeOrganization?.slug ?? "";

  const detailQuery = useQuery({
    queryKey: ["agent", orgId, agentId],
    enabled: !!orgId && !!agentId,
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${orgId}/agents/${agentId}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to load agent");
      return agentDetailSchema.parse(await res.json());
    },
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(
        `/api/organizations/${orgId}/agents/${agentId}/releases`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ changelog: "Published from dashboard" }),
        },
      );
      if (!res.ok) {
        const parsedErr = apiErrorSchema.safeParse(
          await res.json().catch(() => null),
        );
        throw new Error(
          parsedErr.success && parsedErr.data.message
            ? parsedErr.data.message
            : `Publish failed (${res.status})`,
        );
      }
      return res.json();
    },
    onSuccess: async () => {
      toast.add({ title: t("agents.releasePublished"), type: "success" });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["agent", orgId, agentId] }),
        queryClient.invalidateQueries({ queryKey: ["agents", orgId] }),
      ]);
    },
    onError: (error: Error) => {
      toast.add({ title: error.message, type: "error" });
    },
  });

  const routes = pathsConfig.dashboard.organization(orgSlug).agents;
  const links = [
    { label: t("agents.overview"), href: routes.detail(agentId) },
    { label: t("agents.knowledge"), href: routes.knowledge(agentId) },
    { label: t("agents.playground"), href: routes.playground(agentId) },
    { label: t("agents.deploy.nav"), href: routes.deploy(agentId) },
    { label: t("channels.agentTab.nav"), href: routes.channels(agentId) },
  ];

  return (
    <div className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-semibold">
            {detailQuery.data?.agent.name ?? t("agents.defaultName")}
          </h1>
          {detailQuery.data?.agent.status && (
            <Badge
              variant={
                detailQuery.data.agent.status === "active"
                  ? "default"
                  : "secondary"
              }
            >
              {isAgentStatus(detailQuery.data.agent.status)
                ? t(`agents.agentStatus.${detailQuery.data.agent.status}`)
                : detailQuery.data.agent.status}
            </Badge>
          )}
        </div>
        <nav aria-label={t("agents.navLabel")} className="flex flex-wrap gap-2">
          {links.map((item) => {
            const active = pathname.endsWith(item.href);
            return (
              <Button
                key={item.href}
                variant={active ? "default" : "outline"}
                size="sm"
                nativeButton={false}
                render={<Link href={item.href} />}
              >
                {item.label}
              </Button>
            );
          })}
        </nav>
      </div>
      <Button
        size="sm"
        disabled={!orgId || publishMutation.isPending}
        onClick={() => publishMutation.mutate()}
      >
        {publishMutation.isPending
          ? t("agents.publishing")
          : t("agents.publish")}
      </Button>
    </div>
  );
}
