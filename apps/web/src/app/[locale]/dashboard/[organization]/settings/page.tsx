import { notFound } from "next/navigation";

import { getOrganization } from "~/lib/auth/server";
import { getMetadata } from "~/lib/metadata";
import { OrganizationDangerZone } from "~/modules/organization/settings/danger-zone";
import { EditLogo } from "~/modules/organization/settings/edit-logo";
import { EditName } from "~/modules/organization/settings/edit-name";
import { EditTimeZone } from "~/modules/organization/settings/edit-time-zone";
import { EditTwoFactorPolicy } from "~/modules/organization/settings/edit-two-factor-policy";

export const generateMetadata = getMetadata({
  title: "organization:settings.title",
  description: "organization:settings.header.description",
});

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ organization: string }>;
}) {
  const { organization } = await params;
  const activeOrganization = await getOrganization({ slug: organization });

  if (!activeOrganization) {
    return notFound();
  }

  return (
    <>
      <EditLogo organizationId={activeOrganization.id} />
      <EditName organizationId={activeOrganization.id} />
      <EditTimeZone organizationId={activeOrganization.id} />
      <EditTwoFactorPolicy organizationId={activeOrganization.id} />
      <OrganizationDangerZone organizationId={activeOrganization.id} />
    </>
  );
}
