"use client";

import { useQuery } from "@tanstack/react-query";

import { useTranslation } from "@workspace/i18n";

import { inbox } from "../lib/api";
import { formatBadgeCount } from "../lib/format";

/**
 * Conversations waiting for a human, on the Inbox nav item. The layout seeds
 * the query on the server, so the first paint and hydration agree; the query
 * then polls (paused while the tab is hidden). Renders nothing for an empty
 * queue or before any data. The link's accessible name becomes
 * "Inbox, 3 waiting"; the visible pill is decorative.
 */
export function InboxNavBadge({ organizationId }: { organizationId: string }) {
  const { t, i18n } = useTranslation("common");
  const { data } = useQuery(inbox.queries.counts(organizationId));
  const waiting = data?.counts.waiting ?? 0;
  if (waiting <= 0) return null;

  return (
    <>
      <span className="sr-only">
        {t("inboxWaiting", {
          count: waiting,
          formatted: formatBadgeCount(waiting, i18n.language),
        })}
      </span>
      <span
        aria-hidden
        data-slot="inbox-nav-badge"
        className="bg-primary text-primary-foreground ms-auto flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-medium tabular-nums group-data-[collapsible=icon]:hidden"
      >
        {formatBadgeCount(waiting, i18n.language)}
      </span>
    </>
  );
}
