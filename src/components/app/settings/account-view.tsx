"use client";
// Account — per-user credentials (password, 2FA, sessions, email verification).
// ISSUE-107: the settings view is ADMIN-gated in the sidebar, which made these
// requireUser() endpoints unreachable for SUPPORT_AGENT / AGENT_MANAGER /
// VIEWER — their own password change and 2FA were locked out. The security tab
// body is per-user by design, so it mounts here directly (zero code
// duplication); admins keep the same tab inside Settings.

import { useI18n } from "@/lib/i18n";
import { PageHeader } from "@/components/shared/ui-bits";
import { SecurityTab } from "./security-tab";

export function AccountView() {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("auth.accountSettings")} subtitle={t("auth.accountSettingsDesc")} />
      <SecurityTab />
    </div>
  );
}
