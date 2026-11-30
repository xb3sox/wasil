import { notFound } from "next/navigation";

import { getPathname, isKey } from "@workspace/i18n";

import { pathsConfig } from "~/config/paths";
import {
  getMemberByUserId,
  getOrganization,
  getSession,
} from "~/lib/auth/server";
import { getLocale, getTranslation } from "~/lib/i18n";
import {
  getSettingsNav,
  toNavRole,
} from "~/modules/common/layout/dashboard/nav/config";
import { SettingsNav } from "~/modules/organization/settings/settings-nav";

import type { SettingsSection } from "~/modules/organization/settings/settings-nav";

/** Every settings section shares one sub-nav, built from the nav config for the member's role. */
export default async function SettingsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ organization: string }>;
}) {
  const { organization } = await params;
  const [activeOrganization, session, locale] = await Promise.all([
    getOrganization({ slug: organization }),
    getSession(),
    getLocale(),
  ]);

  if (!activeOrganization) {
    return notFound();
  }

  const member = await getMemberByUserId({
    organizationId: activeOrganization.id,
    userId: session?.user?.id ?? "",
  });
  const { t, i18n } = await getTranslation({ ns: "common" });
  const paths = pathsConfig.dashboard.organization(organization);

  const sections: SettingsSection[] = getSettingsNav(
    toNavRole(member?.role),
  ).map((entry) => {
    const href = entry.href(paths);
    return {
      id: entry.id,
      label: isKey(entry.label, i18n, "common") ? t(entry.label) : entry.label,
      href: getPathname({ locale, path: href }),
      segment: href.slice(paths.settings.index.length + 1) || null,
    };
  });

  return (
    <>
      <SettingsNav
        label={t("settings")}
        hint={t("settingsNavHint")}
        sections={sections}
      />
      {children}
    </>
  );
}
