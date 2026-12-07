import { notFound } from "next/navigation";

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui-web/tabs";

import { getOrganization } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import { InvitationsDataTable } from "~/modules/organization/invitations/data-table/invitations-data-table";
import { MembersDataTable } from "~/modules/organization/members/data-table/members-data-table";
import { InviteMember } from "~/modules/organization/members/invite-member";

export const generateMetadata = getMetadata({
  title: "organization:members.title",
  description: "organization:members.header.description",
});

export default async function MembersPage({
  params,
}: {
  params: Promise<{ organization: string }>;
}) {
  const { organization } = await params;
  const activeOrganization = await getOrganization({ slug: organization });

  if (!activeOrganization) {
    return notFound();
  }

  const { t } = await getTranslation({ ns: "organization" });

  return (
    <>
      <Tabs
        defaultValue="members"
        className="mt-6 w-full [contain:inline-size]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="members">{t("members.title")}</TabsTrigger>
            <TabsTrigger value="invitations">
              {t("invitations.title")}
            </TabsTrigger>
          </TabsList>
          {/* Invite opens a dialog (#292); hidden for members who cannot. */}
          <InviteMember organizationId={activeOrganization.id} />
        </div>

        <TabsContent value="members">
          <MembersDataTable organizationId={activeOrganization.id} />
        </TabsContent>
        <TabsContent value="invitations">
          <InvitationsDataTable organizationId={activeOrganization.id} />
        </TabsContent>
      </Tabs>
    </>
  );
}
