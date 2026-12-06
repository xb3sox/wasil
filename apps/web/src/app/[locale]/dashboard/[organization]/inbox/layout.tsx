import { cookies } from "next/headers";
import { Suspense } from "react";

import { getSession } from "~/lib/auth/server";
import { SegmentErrorBoundary } from "~/modules/common/states/segment-error-boundary";
import { InboxView } from "~/modules/inbox/components/inbox-view";
import {
  contactPanelCookie,
  isPanelOpen,
} from "~/modules/inbox/lib/panel-state";

import Loading from "./loading";

/**
 * The inbox shell lives in the layout so the list (filters, scroll, loaded
 * pages) survives moving between conversations. The selected conversation is
 * the `[conversationId]` segment, read by `InboxView`; its pages render
 * nothing, so `children` is not rendered. Next puts `loading.tsx` and
 * `error.tsx` around `children` only, so the layout wraps the shell in the
 * same skeleton and error boundary itself.
 */
export default function InboxLayout() {
  return (
    <SegmentErrorBoundary>
      <Suspense fallback={<Loading />}>
        <InboxShell />
      </Suspense>
    </SegmentErrorBoundary>
  );
}

/**
 * The contact panel's remembered state is read from the user's cookie here,
 * so the server renders it open or closed and hydration agrees.
 */
async function InboxShell() {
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
