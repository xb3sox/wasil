import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getPathname, isKey } from "@workspace/i18n";
import { Skeleton } from "@workspace/ui-web/skeleton";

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

/**
 * Every settings section shares one page header: the section title, then the
 * sub-nav below it (like the agent pages), built from the nav config for the
 * member's role. It loads in its own Suspense boundary so `children` (wrapped
 * in `loading.tsx`) shows the settings skeleton straight away.
 */
export default function SettingsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ organization: string }>;
}) {
  return (
    <>
      <Suspense fallback={<SettingsNavSkeleton />}>
        <SettingsSubNav params={params} />
      </Suspense>
      {children}
    </>
  );
}

function SettingsNavSkeleton() {
  return (
    <div aria-hidden className="flex w-full flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="flex w-full gap-1 border-b pb-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-8 w-24" />
        ))}
      </div>
    </div>
  );
}

async function SettingsSubNav({
  params,
}: {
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
  const [{ t, i18n }, organizationT, dashboardT] = await Promise.all([
    getTranslation({ ns: "common" }),
    getTranslation({ ns: "organization" }),
    getTranslation({ ns: "dashboard" }),
  ]);
  const descriptions: Record<string, string> = {
    general: organizationT.t("settings.header.description"),
    members: organizationT.t("members.header.description"),
    channels: dashboardT.t("channels.description"),
    integrations: dashboardT.t("integrations.description"),
    billing: organizationT.t("billing.description"),
  };
  const paths = pathsConfig.dashboard.organization(organization);

  const sections: SettingsSection[] = getSettingsNav(
    toNavRole(member?.role),
  ).map((entry) => {
    const href = entry.href(paths);
    return {
      id: entry.id,
      label: isKey(entry.label, i18n, "common") ? t(entry.label) : entry.label,
      description: descriptions[entry.id],
      href: getPathname({ locale, path: href }),
      segment: href.slice(paths.settings.index.length + 1) || null,
    };
  });

  return (
    <SettingsNav
      label={t("settings")}
      hint={t("settingsNavHint")}
      sections={sections}
    />
  );
}
