"use client";

import { useTranslation } from "@workspace/i18n";

import {
  SettingsCard,
  SettingsCardContent,
  SettingsCardDescription,
  SettingsCardHeader,
  SettingsCardTitle,
} from "~/modules/common/layout/dashboard/settings-card";

import { DeleteOrganization } from "./delete-organization";
import { LeaveOrganization } from "./leave-organization";

/**
 * The one danger zone at the bottom of workspace settings (#292): leave and
 * delete share a single quiet section instead of stacked tinted boxes.
 */
export const OrganizationDangerZone = ({
  organizationId,
}: {
  organizationId: string;
}) => {
  const { t } = useTranslation("organization");

  return (
    <SettingsCard variant="destructive">
      <SettingsCardHeader>
        <SettingsCardTitle>{t("dangerZone.title")}</SettingsCardTitle>
        <SettingsCardDescription>
          {t("dangerZone.description")}
        </SettingsCardDescription>
      </SettingsCardHeader>
      <SettingsCardContent className="divide-y">
        <LeaveOrganization organizationId={organizationId} />
        <DeleteOrganization organizationId={organizationId} />
      </SettingsCardContent>
    </SettingsCard>
  );
};
