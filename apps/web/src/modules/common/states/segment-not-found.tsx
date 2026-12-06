import { buttonVariants } from "@workspace/ui-web/button";
import { EmptyState } from "@workspace/ui-web/empty-state";
import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";

/**
 * `not-found.tsx` body for a dashboard segment: stays inside the workspace
 * shell and links back to the dashboard instead of the marketing home.
 */
export async function SegmentNotFound() {
  const { t } = await getTranslation({ ns: "common" });

  return (
    <EmptyState
      icon={<Icons.Search />}
      title={t("error.notFound")}
      description={t("error.resourceDoesNotExist")}
    >
      <TurboLink
        href={pathsConfig.dashboard.user.index}
        className={buttonVariants({ variant: "outline" })}
      >
        {t("goToDashboard")}
      </TurboLink>
    </EmptyState>
  );
}
