"use client";

import { BillingPlan, getPlanEntitlements } from "@workspace/billing";
import { useTranslation } from "@workspace/i18n";
import { EmptyState } from "@workspace/ui-web/empty-state";
import { Icons } from "@workspace/ui-web/icons";

const BYTES_PER_MB = 1024 * 1024;

/**
 * Prices are not decided (#70) and no billing provider is configured, so
 * there is nothing to upgrade to and no price to show. The Empty pattern
 * states that, then lists only what the API enforces today: the limits from
 * the entitlements (the fallback for any workspace without a purchase).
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
    <EmptyState
      className="mt-6"
      icon={<Icons.CreditCard />}
      title={t("settings.notEnabled.title")}
      description={t("settings.notEnabled.description")}
    >
      <section
        aria-label={t("settings.notEnabled.limitsTitle")}
        className="flex flex-col items-center gap-3"
      >
        <h3 className="text-sm font-medium">
          {t("settings.notEnabled.limitsTitle")}
        </h3>
        <ul className="grid gap-2 text-start sm:grid-cols-2 sm:gap-x-8">
          {items.map((item) => (
            <li key={item} className="flex items-center gap-2 text-sm">
              <Icons.Check
                aria-hidden
                className="text-muted-foreground size-4 shrink-0"
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>
    </EmptyState>
  );
};
