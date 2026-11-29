"use client";

import { useParams } from "next/navigation";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Skeleton } from "@workspace/ui-web/skeleton";

import { pathsConfig } from "~/config/paths";
import { authClient } from "~/lib/auth/client";
import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";

import { ConversationList } from "./conversation-list";
import { Notice } from "./notice";
import { Thread } from "./thread";

/**
 * Two-pane inbox: conversation list on the inline-start side, the selected
 * thread beside it. The selected conversation is the `[conversationId]` route
 * segment, so it is deep-linkable and back/forward move between threads. Below
 * `lg` only one pane shows at a time (list, or thread with a back control).
 */
export function InboxView() {
  const { t } = useTranslation("dashboard");
  const params = useParams<{ conversationId?: string }>();
  const selectedId = params.conversationId;
  const { activeOrganization } = useActiveOrganization();
  const session = authClient.useSession();

  if (!activeOrganization) {
    return <Skeleton className="h-[32rem] w-full" />;
  }

  const paths = pathsConfig.dashboard.organization(activeOrganization.slug);

  return (
    <div className="bg-card relative flex h-[calc(100dvh-10rem)] min-h-[32rem] w-full overflow-hidden rounded-xl border lg:h-[calc(100dvh-9rem)]">
      <aside
        aria-label={t("inbox.listLabel")}
        className={cn(
          "min-w-0 flex-col lg:flex lg:w-80 lg:shrink-0 lg:border-e xl:w-96",
          selectedId ? "hidden" : "flex w-full",
        )}
      >
        <ConversationList
          organizationId={activeOrganization.id}
          organizationSlug={activeOrganization.slug}
          selectedId={selectedId}
        />
      </aside>
      <section
        className={cn(
          "min-w-0 flex-1 flex-col lg:flex",
          selectedId ? "flex" : "hidden",
        )}
      >
        {selectedId ? (
          <Thread
            key={selectedId}
            organizationId={activeOrganization.id}
            conversationId={selectedId}
            currentUserId={session.data?.user.id}
            backHref={paths.inbox.index}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center">
            <Notice
              title={t("inbox.selectTitle")}
              description={t("inbox.selectDescription")}
            />
          </div>
        )}
      </section>
    </div>
  );
}
