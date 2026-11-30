import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Avatar, AvatarFallback } from "@workspace/ui-web/avatar";
import { Badge } from "@workspace/ui-web/badge";

import { TurboLink as Link } from "~/modules/common/turbo-link";

import { formatRelativeTime } from "../lib/format";
import { contactLabel } from "../lib/state";
import { ChannelIcon, HandlingBadge } from "./conversation-meta";
import { LabelChip } from "./label-chip";

import type { ConversationSummary } from "../lib/types";

const MAX_ROW_LABELS = 2;

export function ConversationRow({
  conversation,
  href,
  selected,
}: {
  conversation: ConversationSummary;
  href: string;
  selected: boolean;
}) {
  const { t, i18n } = useTranslation("dashboard");
  const name = contactLabel(conversation, t("inbox.guest"));
  const unread = conversation.unreadCount;
  const preview = conversation.lastMessage?.content ?? t("inbox.noMessages");

  return (
    <li>
      <Link
        href={href}
        data-conversation-id={conversation.id}
        data-conversation-name={name}
        aria-current={selected ? "page" : undefined}
        className={cn(
          "hover:bg-accent/60 focus-visible:outline-ring flex min-h-16 gap-3 border-b px-3 py-3 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2",
          selected && "bg-accent",
        )}
      >
        <Avatar>
          <AvatarFallback>{Array.from(name)[0]?.toUpperCase()}</AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-baseline gap-2">
            <span
              dir="auto"
              className={cn(
                "min-w-0 flex-1 truncate text-sm",
                unread > 0 ? "font-semibold" : "font-medium",
              )}
            >
              {name}
            </span>
            <time
              dateTime={conversation.lastMessageAt}
              className="text-muted-foreground shrink-0 text-xs"
            >
              {formatRelativeTime(conversation.lastMessageAt, i18n.language)}
            </time>
          </div>
          <p
            dir="auto"
            className={cn(
              "truncate text-sm",
              unread > 0 ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {preview}
          </p>
          <div className="flex items-center gap-2">
            <ChannelIcon channel={conversation.channel} />
            <HandlingBadge status={conversation.status} />
            {unread > 0 ? (
              <Badge
                className="ms-auto"
                aria-label={t("inbox.unread", { unread })}
              >
                {unread}
              </Badge>
            ) : null}
          </div>
          {conversation.labels.length > 0 ? (
            <ul
              aria-label={t("inbox.labels.heading")}
              className="flex flex-wrap items-center gap-1"
            >
              {conversation.labels.slice(0, MAX_ROW_LABELS).map((label) => (
                <li key={label.id} className="flex min-w-0">
                  <LabelChip name={label.name} color={label.color} />
                </li>
              ))}
              {conversation.labels.length > MAX_ROW_LABELS ? (
                <li className="text-muted-foreground text-xs">
                  +{conversation.labels.length - MAX_ROW_LABELS}
                </li>
              ) : null}
            </ul>
          ) : null}
        </div>
      </Link>
    </li>
  );
}
