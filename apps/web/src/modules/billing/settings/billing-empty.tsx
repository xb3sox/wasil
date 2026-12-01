"use client";

import { BillingPlan, getPlanEntitlements } from "@workspace/billing";
import { useTranslation } from "@workspace/i18n";
import { Icons } from "@workspace/ui-web/icons";

import {
  SettingsCard,
  SettingsCardContent,
  SettingsCardHeader,
  SettingsCardTitle,
  SettingsCardDescription,
} from "~/modules/common/layout/dashboard/settings-card";

const BYTES_PER_MB = 1024 * 1024;

/**
 * Prices are not decided and no billing provider is configured, so there is
 * nothing to upgrade to. Show only what the API enforces today: the limits
 * from the entitlements (the fallback for any workspace without a purchase).
 */
export const BillingEmpty = () => {
  const { t } = useTranslation("billing");
  const limits = getPlanEntitlements(BillingPlan.FREE);

  const items = [
    t("settings.notEnabled.agents", { count: limits.maxAgents }),
    t("settings.notEnabled.messages", { count: limits.maxMonthlyMessages }),
    t("settings.notEnabled.sources", { count: limits.maxSourcesPerAgent }),
    t("settings.notEnabled.storage", {
      count: Math.round(limits.maxStorageBytes / BYTES_PER_MB),
    }),
  ];

  return (
    <SettingsCard>
      <SettingsCardHeader>
        <SettingsCardTitle>{t("settings.notEnabled.title")}</SettingsCardTitle>

        <SettingsCardDescription>
          {t("settings.notEnabled.description")}
        </SettingsCardDescription>
      </SettingsCardHeader>

      <SettingsCardContent className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">
          {t("settings.notEnabled.limitsTitle")}
        </h3>
        <ul className="grid gap-2 sm:grid-cols-2">
          {items.map((item) => (
            <li key={item} className="flex items-center gap-2 text-sm">
              <Icons.Check aria-hidden className="size-4.5 shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </SettingsCardContent>
    </SettingsCard>
  );
};
