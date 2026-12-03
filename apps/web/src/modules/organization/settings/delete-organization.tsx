"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { MemberRole } from "@workspace/auth";
import { isSubscriptionActive } from "@workspace/billing";
import { useTranslation } from "@workspace/i18n";
import { Alert, AlertTitle, AlertDescription } from "@workspace/ui-web/alert";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import { toast } from "@workspace/ui-web/toast";

import { pathsConfig } from "~/config/paths";
import { authClient } from "~/lib/auth/client";
import { billing } from "~/modules/billing/lib/api";
import { useLocaleRouter } from "~/modules/common/hooks/use-locale-router";
import {
  SettingsCard,
  SettingsCardHeader,
  SettingsCardTitle,
  SettingsCardDescription,
  SettingsCardFooter,
  SettingsCardContent,
} from "~/modules/common/layout/dashboard/settings-card";
import { TurboLink } from "~/modules/common/turbo-link";
import { TypedConfirmDialog } from "~/modules/common/typed-confirm/typed-confirm-dialog";
import { organization } from "~/modules/organization/lib/api";

import { useActiveOrganization } from "../hooks/use-active-organization";

export const DeleteOrganization = ({
  organizationId,
}: {
  organizationId: string;
}) => {
  const { t } = useTranslation("organization");
  const { activeMember } = useActiveOrganization();

  const { data: activeOrganization } = useQuery(
    organization.queries.get({ id: organizationId }),
  );

  const hasDeletePermission = authClient.organization.checkRolePermission({
    permissions: {
      organization: ["delete"],
    },
    role: activeMember?.role ?? MemberRole.MEMBER,
  });

  const summary = useQuery({
    ...billing.queries.summary.get(organizationId),
    enabled: !!activeOrganization && hasDeletePermission,
  });

  const activeSubscriptions = useMemo(
    () =>
      summary.data?.flatMap((customer) =>
        customer.subscriptions.filter(isSubscriptionActive),
      ),
    [summary.data],
  );

  const canDelete = useMemo(() => {
    return (
      hasDeletePermission && !summary.isLoading && !activeSubscriptions?.length
    );
  }, [hasDeletePermission, summary.isLoading, activeSubscriptions]);

  if (!activeOrganization) {
    return null;
  }

  return (
    <SettingsCard variant="destructive" disabled={!hasDeletePermission}>
      <SettingsCardHeader>
        <SettingsCardTitle>{t("delete.title")}</SettingsCardTitle>
        <SettingsCardDescription>
          {t("delete.description")}
        </SettingsCardDescription>
      </SettingsCardHeader>

      {hasDeletePermission &&
        activeSubscriptions &&
        activeSubscriptions.length > 0 && (
          <SettingsCardContent className="flex flex-col gap-2">
            <TurboLink
              href={
                pathsConfig.dashboard.organization(activeOrganization.slug)
                  .settings.billing
              }
              className="group"
            >
              <Alert
                variant="destructive"
                className="group-hover:bg-destructive/10 transition-colors"
              >
                <Icons.AlertTriangle />
                <AlertTitle>
                  {t("delete.blocker.subscriptions.title", {
                    count: activeSubscriptions.length,
                  })}
                </AlertTitle>
                <AlertDescription>
                  {t("delete.blocker.subscriptions.description", {
                    count: activeSubscriptions.length,
                  })}
                </AlertDescription>
              </Alert>
            </TurboLink>
          </SettingsCardContent>
        )}

      <SettingsCardFooter>
        {hasDeletePermission ? (
          <ConfirmModal
            organizationId={activeOrganization.id}
            organizationName={activeOrganization.name}
            render={
              <Button
                size="sm"
                className="ms-auto"
                variant="destructive"
                disabled={!canDelete}
              >
                {t("delete.cta")}
              </Button>
            }
          />
        ) : (
          t("delete.blocker.missingPermission")
        )}
      </SettingsCardFooter>
    </SettingsCard>
  );
};

const ConfirmModal = ({
  render,
  organizationId,
  organizationName,
}: {
  render: React.ReactElement;
  organizationId: string;
  organizationName: string;
}) => {
  const { t } = useTranslation(["common", "organization"]);
  const router = useLocaleRouter();

  const deleteOrganization = useMutation({
    ...organization.mutations.delete,
    onSuccess: () => {
      toast.add({ title: t("delete.success"), type: "success" });
      router.replace(pathsConfig.dashboard.user.index);
    },
  });

  return (
    <TypedConfirmDialog
      trigger={render}
      title={t("delete.title")}
      description={t("delete.disclaimer")}
      phrase={organizationName}
      confirmLabel={t("common:delete")}
      pending={deleteOrganization.isPending}
      onConfirm={() => deleteOrganization.mutate({ organizationId })}
    />
  );
};
