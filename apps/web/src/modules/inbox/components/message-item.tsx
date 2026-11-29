import { useTranslation } from "@workspace/i18n";
import { Bubble, BubbleContent } from "@workspace/ui-web/bubble";
import { Icons } from "@workspace/ui-web/icons";
import { Marker, MarkerContent, MarkerIcon } from "@workspace/ui-web/marker";
import {
  Message,
  MessageContent,
  MessageFooter,
  MessageHeader,
} from "@workspace/ui-web/message";

import { formatClock } from "../lib/format";
import { systemEventKey } from "../lib/state";

import type { InboxMessage } from "../lib/types";

export function MessageItem({
  message,
  currentUserId,
  assigneeName,
  assigneeId,
}: {
  message: InboxMessage;
  currentUserId: string | undefined;
  assigneeId: string | null | undefined;
  assigneeName: string | null | undefined;
}) {
  const { t, i18n } = useTranslation("dashboard");
  const time = formatClock(message.createdAt, i18n.language);

  if (message.senderType === "system") {
    const systemEvent = systemEventKey(message.content, message.senderRef);
    return (
      <Marker className="my-1 justify-center rounded-md px-2">
        <MarkerIcon>
          <Icons.Info />
        </MarkerIcon>
        <MarkerContent dir="auto" className="text-center">
          {systemEvent
            ? t(`inbox.systemEvents.${systemEvent}`)
            : message.content}
          <span className="ms-2 tabular-nums">{time}</span>
        </MarkerContent>
      </Marker>
    );
  }

  const isVisitor = message.senderType === "visitor";
  const isNote = message.senderType === "note";
  const isAi = message.senderType === "agent";
  const isMe = !!currentUserId && message.senderRef === currentUserId;

  const sender = isVisitor
    ? t("inbox.senders.visitor")
    : isAi
      ? t("inbox.senders.agent")
      : isMe
        ? t("inbox.senders.you")
        : message.senderRef && message.senderRef === assigneeId && assigneeName
          ? assigneeName
          : t("inbox.senders.staff");

  return (
    <Message align={isVisitor ? "start" : "end"}>
      <MessageContent>
        <MessageHeader className="gap-1.5">
          {isNote ? (
            <Icons.StickyNote aria-hidden className="size-3.5" />
          ) : isAi ? (
            <Icons.Bot aria-hidden className="size-3.5" />
          ) : null}
          <span className="truncate">
            {isNote ? `${t("inbox.senders.note")} · ${sender}` : sender}
          </span>
        </MessageHeader>
        <Bubble
          align={isVisitor ? "start" : "end"}
          variant={
            isVisitor
              ? "secondary"
              : isNote
                ? "outline"
                : isAi
                  ? "tinted"
                  : "default"
          }
        >
          <BubbleContent
            className={
              isNote
                ? "border-warning/70! bg-warning/15! border-dashed"
                : undefined
            }
          >
            <p dir="auto" className="text-sm whitespace-pre-wrap">
              {message.content}
            </p>
          </BubbleContent>
        </Bubble>
        <MessageFooter className="gap-2 tabular-nums">
          <time dateTime={message.createdAt}>{time}</time>
          {message.deliveryStatus === "pending" &&
          message.senderType === "human" ? (
            <span>{t("inbox.thread.queued")}</span>
          ) : null}
          {message.deliveryStatus === "failed" ? (
            <span className="text-destructive">{t("inbox.thread.failed")}</span>
          ) : null}
        </MessageFooter>
      </MessageContent>
    </Message>
  );
}
