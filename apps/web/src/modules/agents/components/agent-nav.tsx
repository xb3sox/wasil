"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as z from "zod";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import { tabsListVariants } from "@workspace/ui-web/tabs";
import { toast } from "@workspace/ui-web/toast";

import { pathsConfig } from "~/config/paths";
import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";

import { agentDetailQuery } from "../lib/agent-detail";
import { AgentStatus } from "./agent-status";

const apiErrorSchema = z.object({
  message: z.string().optional(),
});

export function AgentNav({ agentId }: { agentId: string }) {
  const { t } = useTranslation("dashboard");
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { activeOrganization } = useActiveOrganization();
  const orgId = activeOrganization?.id ?? "";
  const orgSlug = activeOrganization?.slug ?? "";

  const detailQuery = useQuery(agentDetailQuery(orgId, agentId));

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
  // Sub-pages (e.g. knowledge/unanswered) keep their section selected.
  const selected =
    links.find((item) => pathname.endsWith(item.href)) ??
    links.find(
      (item, index) => index > 0 && pathname.includes(`${item.href}/`),
    ) ??
    links[0];
  const agent = detailQuery.data?.agent;

  return (
    <header className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="bg-accent text-accent-foreground grid size-11 shrink-0 place-items-center rounded-lg">
            <Icons.Brain aria-hidden className="size-5" />
          </span>
          <div className="min-w-0">
            <h1 className="font-heading text-2xl font-semibold sm:text-3xl">
              {selected?.label}
            </h1>
            <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <bdi className="break-all">
                {agent?.name ?? t("agents.defaultName")}
              </bdi>
              {agent && <AgentStatus status={agent.status} />}
            </div>
          </div>
        </div>
        <Button
          disabled={!orgId || publishMutation.isPending}
          onClick={() => publishMutation.mutate()}
        >
          {publishMutation.isPending
            ? t("agents.publishing")
            : t("agents.publish")}
        </Button>
      </div>
      <nav aria-label={t("agents.navLabel")} className="overflow-x-auto">
        <div
          className={cn(
            tabsListVariants({ variant: "line" }),
            "min-w-full justify-start px-1 pt-1",
          )}
        >
          {links.map((item) => {
            const active = item === selected;
            return (
              <Button
                key={item.href}
                variant="link"
                nativeButton={false}
                render={
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                  />
                }
                className="text-muted-foreground hover:text-foreground aria-[current=page]:text-primary aria-[current=page]:border-primary min-h-10 rounded-none border-b-2 border-transparent px-3 py-0 hover:no-underline focus-visible:-outline-offset-3 active:scale-100"
              >
                {item.label}
              </Button>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
