"use client";

import { useQuery } from "@tanstack/react-query";

import { useTranslation } from "@workspace/i18n";
import { buttonVariants } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import { Skeleton } from "@workspace/ui-web/skeleton";

import { pathsConfig } from "~/config/paths";
import {
  ModeBadge,
  StatusBadge,
} from "~/modules/channels/components/connection-badges";
import { channels } from "~/modules/channels/lib/api";
import {
  canManageChannels,
  connectionsForAgent,
} from "~/modules/channels/lib/state";
import { TurboLink as Link } from "~/modules/common/turbo-link";
import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";

/** Which channels answer through this agent, with links to manage them. */
export function AgentChannelsTab({ agentId }: { agentId: string }) {
  const { t } = useTranslation("dashboard");
  const { activeOrganization, activeMember } = useActiveOrganization();
  const orgId = activeOrganization?.id ?? "";
  const routes = pathsConfig.dashboard.organization(
    activeOrganization?.slug ?? "",
  );
  const canManage = canManageChannels(activeMember?.role);

  const query = useQuery({
    ...channels.queries.connections(orgId),
    enabled: !!orgId && canManage,
  });
  const routed = connectionsForAgent(query.data?.connections ?? [], agentId);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">
          {t("channels.agentTab.title")}
        </h2>
        <p className="text-muted-foreground text-sm">
          {t("channels.agentTab.description")}
        </p>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader className="gap-1 space-y-0 p-4 sm:p-5">
            <h3 className="flex items-center gap-2 font-semibold">
              <Icons.Globe2 aria-hidden className="text-primary size-4" />
              {t("channels.website.title")}
            </h3>
            <CardDescription>
              {t("channels.agentTab.websiteBody")}
            </CardDescription>
          </CardHeader>
          <CardContent className="px-4 pb-4 sm:px-5 sm:pb-5">
            <Link
              href={routes.agents.deploy(agentId)}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              {t("channels.website.openDeploy")}
              <Icons.ArrowUpRight
                aria-hidden="true"
                className="rtl:-scale-x-100"
              />
            </Link>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="gap-1 space-y-0 p-4 sm:p-5">
            <h3 className="flex items-center gap-2 font-semibold">
              <Icons.MessageCircle
                aria-hidden
                className="text-primary size-4"
              />
              {t("channels.whatsapp.title")}
            </h3>
            <CardDescription>
              {t("channels.agentTab.whatsappBody")}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 px-4 pb-4 sm:px-5 sm:pb-5">
            {!activeMember ? (
              <Skeleton className="h-12 w-full" />
            ) : !canManage ? (
              <p className="text-muted-foreground text-sm">
                {t("channels.whatsapp.restrictedBody")}
              </p>
            ) : query.isPending ? (
              <Skeleton className="h-12 w-full" />
            ) : query.isError ? (
              <p className="text-destructive text-sm">
                {t("channels.whatsapp.loadError")}
              </p>
            ) : routed.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                {t("channels.agentTab.none")}
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {routed.map((connection) => {
                  const label =
                    connection.displayPhoneNumber ?? connection.phoneNumberId;
                  return (
                    <li
                      key={connection.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 ps-3"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <bdi dir="ltr" className="font-medium">
                          {label}
                        </bdi>
                        <ModeBadge sandbox={connection.sandbox} />
                        <StatusBadge status={connection.status} />
                      </div>
                      <Link
                        href={`${routes.channels}?connection=${encodeURIComponent(connection.id)}`}
                        className={buttonVariants({
                          variant: "outline",
                          size: "sm",
                        })}
                        aria-label={t("channels.whatsapp.manageFor", {
                          name: label,
                        })}
                      >
                        {t("channels.whatsapp.manage")}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            {canManage ? (
              <div>
                <Link
                  href={`${routes.channels}?connect=1`}
                  className={buttonVariants({ variant: "ghost", size: "sm" })}
                >
                  <Icons.Plus aria-hidden="true" />
                  {t("channels.whatsapp.connect")}
                </Link>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
