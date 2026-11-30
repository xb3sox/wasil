import { cookies } from "next/headers";

import { getSession } from "~/lib/auth/server";
import { InboxView } from "~/modules/inbox/components/inbox-view";
import {
  contactPanelCookie,
  isPanelOpen,
} from "~/modules/inbox/lib/panel-state";

/**
 * The inbox shell lives in the layout so the list (filters, scroll, loaded
 * pages) survives moving between conversations. The selected conversation is
 * the `[conversationId]` segment, read by `InboxView`. The contact panel's
 * remembered state is read from the user's cookie here, so the server renders
 * it open or closed and hydration agrees.
 */
export default async function InboxLayout() {
  const session = await getSession();
  const name = contactPanelCookie(session?.user.id ?? "anonymous");
  const store = await cookies();
  return (
    <InboxView
      defaultPanelOpen={isPanelOpen(store.get(name)?.value)}
      panelCookieName={name}
    />
  );
}
