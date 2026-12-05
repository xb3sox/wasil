"use client";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { TurboLink } from "~/modules/common/turbo-link";

/** Fresh-empty CTA for records an agent creates (leads, appointments). */
export function SetUpAgentLink({
  organizationSlug,
}: {
  organizationSlug: string;
}) {
  const { t } = useTranslation("dashboard");
  return (
    <Button
      nativeButton={false}
      render={
        <TurboLink
          href={
            pathsConfig.dashboard.organization(organizationSlug).agents.index
          }
        />
      }
    >
      <Icons.Brain aria-hidden />
      {t("records.setUpAgent")}
    </Button>
  );
}
