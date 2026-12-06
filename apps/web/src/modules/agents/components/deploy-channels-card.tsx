"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Button, buttonVariants } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import { Label } from "@workspace/ui-web/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui-web/select";
import { Skeleton } from "@workspace/ui-web/skeleton";
import { Spinner } from "@workspace/ui-web/spinner";
import { toast } from "@workspace/ui-web/toast";

import { pathsConfig } from "~/config/paths";
import {
  ModeBadge,
  StatusBadge,
} from "~/modules/channels/components/connection-badges";
import { channels } from "~/modules/channels/lib/api";
import {
  canManageChannels,
  connectionsForAgent,
  connectionsToAttach,
} from "~/modules/channels/lib/state";
import { useChannelsErrorText } from "~/modules/channels/lib/use-channels-error";
import { TurboLink as Link } from "~/modules/common/turbo-link";
import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";

/**
 * Channels are connected once in Settings -> Channels; here an agent picks
 * which of them it answers (owners and admins, like the connections API).
 */
export function DeployChannelsCard({ agentId }: { agentId: string }) {
  const { t } = useTranslation("dashboard");
  const { activeOrganization, activeMember } = useActiveOrganization();
  const orgId = activeOrganization?.id ?? "";
  const routes = pathsConfig.dashboard.organization(
    activeOrganization?.slug ?? "",
  );
  const canManage = canManageChannels(activeMember?.role);
  const queryClient = useQueryClient();
  const errorText = useChannelsErrorText();
  const [selected, setSelected] = useState("");

  const query = useQuery({
    ...channels.queries.connections(orgId),
    enabled: !!orgId && canManage,
  });
  const all = query.data?.connections ?? [];
  const routed = connectionsForAgent(all, agentId);
  const others = connectionsToAttach(all, agentId);
  const items = others.map((connection) => ({
    value: connection.id,
    label: connection.displayPhoneNumber ?? connection.phoneNumberId,
  }));

  const attach = useMutation({
    ...channels.mutations.update,
    onSuccess: () => {
      setSelected("");
      toast.add({
        title: t("agents.deploy.channels.attached"),
        type: "success",
      });
      void queryClient.invalidateQueries({ queryKey: channels.key(orgId) });
    },
    onError: (error) => {
      toast.add({ title: errorText(error), type: "error" });
    },
  });

  return (
    <Card id="channels" className="min-w-0 scroll-mt-6">
      <CardHeader className="gap-1 space-y-0 p-4 sm:p-5">
        <h3 className="flex items-center gap-2 font-semibold">
          <Icons.MessageCircle aria-hidden className="text-primary size-4" />
          {t("agents.deploy.channels.title")}
        </h3>
        <CardDescription>
          {t("agents.deploy.channels.description")}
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
        ) : (
          <>
            {routed.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                {t("channels.agentTab.none")}
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {routed.map((connection) => (
                  <li
                    key={connection.id}
                    className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border p-2 ps-3"
                  >
                    <bdi dir="ltr" className="font-medium">
                      {connection.displayPhoneNumber ??
                        connection.phoneNumberId}
                    </bdi>
                    <ModeBadge sandbox={connection.sandbox} />
                    <StatusBadge status={connection.status} />
                  </li>
                ))}
              </ul>
            )}

            {others.length > 0 ? (
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!selected || attach.isPending) return;
                  attach.mutate({
                    organizationId: orgId,
                    connectionId: selected,
                    patch: { agentId },
                  });
                }}
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <Label htmlFor="deploy-attach-channel">
                    {t("agents.deploy.channels.attachLabel")}
                  </Label>
                  <Select
                    items={items}
                    value={selected}
                    onValueChange={(next) => next && setSelected(next)}
                  >
                    <SelectTrigger id="deploy-attach-channel">
                      <SelectValue
                        placeholder={t(
                          "agents.deploy.channels.attachPlaceholder",
                        )}
                      />
                    </SelectTrigger>
                    <SelectContent align="start">
                      {items.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          <bdi dir="ltr">{item.label}</bdi>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  type="submit"
                  size="sm"
                  disabled={!selected || attach.isPending}
                >
                  {attach.isPending ? <Spinner /> : null}
                  {t("agents.deploy.channels.attach")}
                </Button>
              </form>
            ) : null}
            <p className="text-muted-foreground text-xs">
              {t("agents.deploy.channels.moveNote")}
            </p>
          </>
        )}
        {canManage ? (
          <div>
            <Link
              href={routes.channels}
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              <Icons.Settings aria-hidden="true" />
              {t("agents.deploy.channels.manage")}
            </Link>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
