import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { redirect } from "next/navigation";

import { handle } from "@workspace/api/utils";

import { pathsConfig } from "~/config/paths";
import { api } from "~/lib/api/server";
import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import { getQueryClient } from "~/lib/query/server";
import { SettingsHeading } from "~/modules/common/layout/dashboard/settings-heading";
import { organization } from "~/modules/organization/lib/api";
import { DeleteAccount } from "~/modules/user/settings/general/delete-account";
import { EditAvatar } from "~/modules/user/settings/general/edit-avatar";
import { EditName } from "~/modules/user/settings/general/edit-name";
import { LanguageSwitcher } from "~/modules/user/settings/general/language-switcher";

export const generateMetadata = getMetadata({
  title: "auth:account.settings.title",
  description: "auth:account.settings.header.description",
});

export default async function SettingsPage() {
  const session = await getSession();

  if (!session?.user) {
    return redirect(pathsConfig.auth.login);
  }

  const { user } = session;
  const { t } = await getTranslation({ ns: "auth" });

  // The delete card renders its final state (blockers, enabled button) in
  // the server HTML instead of a disabled placeholder that changes after
  // hydration. The billing summary it also reads comes from the layout. On
  // failure nothing is seeded: the card stays disabled and the client
  // fetches, while the other settings still render.
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery({
    ...organization.queries.getBlockingAccountDeletion(user.id),
    queryFn: () =>
      handle(api.organizations["blocking-account-deletion"].$get)({}),
  });

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <SettingsHeading
        title={t("account.settings.header.title")}
        description={t("account.settings.header.description")}
      />
      <EditAvatar user={user} />
      <EditName user={user} />
      <LanguageSwitcher />
      <DeleteAccount user={user} />
    </HydrationBoundary>
  );
}
