import { useId, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import { Marker, MarkerContent, MarkerIcon } from "@workspace/ui-web/marker";
import {
  Message,
  MessageContent,
  MessageFooter,
  MessageHeader,
} from "@workspace/ui-web/message";
import { Textarea } from "@workspace/ui-web/textarea";

import { ChatMessage } from "~/modules/agents/components/chat-message";
import { ConfirmAction } from "~/modules/channels/components/confirm-action";
import { emailReplyOf } from "~/modules/channels/lib/email";

import { formatClock } from "../lib/format";
import {
  deliveryErrorCode,
  failureReasonKey,
  retryActionFor,
  systemEventKey,
} from "../lib/state";

import type { WhatsAppThreadInfo } from "../lib/state";
import type { InboxMessage } from "../lib/types";
import type { EmailReply } from "~/modules/channels/lib/email";

export function MessageItem({
  message,
  currentUserId,
  assigneeName,
  assigneeId,
  whatsapp,
  retrying = false,
  onRetry,
  approving = false,
  onApprove,
}: {
  message: InboxMessage;
  currentUserId: string | undefined;
  assigneeId: string | null | undefined;
  assigneeName: string | null | undefined;
  whatsapp?: WhatsAppThreadInfo | null;
  retrying?: boolean;
  onRetry?: (acceptDuplicateRisk: boolean) => void;
  approving?: boolean;
  /** Sends an email draft (edited text when given); rejects on failure. */
  onApprove?: (content?: string) => Promise<unknown>;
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
  const emailReply = isAi ? emailReplyOf(message.metadata) : null;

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
            {isNote ? `${t("inbox.senders.note")} · ` : null}
            <bdi>{sender}</bdi>
          </span>
        </MessageHeader>
        <ChatMessage
          text={message.content}
          align={isVisitor ? "start" : "end"}
          variant={
            isVisitor
              ? "secondary"
              : isNote
                ? "outline"
                : isAi
                  ? "ai"
                  : "default"
          }
          // Agent replies are markdown; everything else is shown as typed.
          markdown={isAi}
          compact
          className={
            isNote
              ? "border-warning/70! bg-warning/15! border-dashed"
              : undefined
          }
        />
        <MessageFooter className="gap-2 tabular-nums">
          <time dateTime={message.createdAt}>{time}</time>
          {message.deliveryStatus === "pending" &&
          message.senderType === "human" ? (
            <span>{t("inbox.thread.queued")}</span>
          ) : null}
          {message.deliveryStatus === "failed" ? (
            <span className="text-destructive">{t("inbox.thread.failed")}</span>
          ) : null}
          {emailReply ? (
            <span>
              {t(`inbox.emailDraft.state.${emailReply.state}`, {
                to: emailReply.to ?? "",
              })}
            </span>
          ) : null}
        </MessageFooter>
        {emailReply?.state === "draft" && onApprove ? (
          <EmailDraftActions
            content={message.content}
            reply={emailReply}
            approving={approving}
            onApprove={onApprove}
          />
        ) : null}
        {message.deliveryStatus === "failed" && whatsapp ? (
          <FailureDetails
            message={message}
            whatsapp={whatsapp}
            retrying={retrying}
            onRetry={onRetry}
          />
        ) : null}
      </MessageContent>
    </Message>
  );
}

/**
 * Approve / Edit & send for an AI email draft. Nothing reaches the customer
 * until staff send it; a failed send stays a draft with its error shown.
 */
function EmailDraftActions({
  content,
  reply,
  approving,
  onApprove,
}: {
  content: string;
  reply: EmailReply;
  approving: boolean;
  onApprove: (content?: string) => Promise<unknown>;
}) {
  const { t } = useTranslation("dashboard");
  const editorId = useId();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(content);
  const trimmed = text.trim();

  const send = (edited?: string) => {
    // Errors are toasted by the mutation; the draft stays open for a retry.
    onApprove(edited).then(
      () => setEditing(false),
      () => undefined,
    );
  };

  return (
    <div className="flex flex-col items-end gap-2 text-xs">
      {reply.lastError ? (
        <p role="note" className="text-destructive">
          {t("inbox.emailDraft.lastError")}
        </p>
      ) : null}
      {editing ? (
        <form
          className="flex w-full flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (trimmed) send(trimmed === content.trim() ? undefined : trimmed);
          }}
        >
          <label htmlFor={editorId} className="sr-only">
            {t("inbox.emailDraft.editLabel")}
          </label>
          <Textarea
            id={editorId}
            dir="auto"
            value={text}
            maxLength={20_000}
            disabled={approving}
            onChange={(event) => setText(event.target.value)}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={approving}
              onClick={() => {
                setText(content);
                setEditing(false);
              }}
            >
              {t("inbox.emailDraft.cancel")}
            </Button>
            <Button type="submit" size="xs" disabled={approving || !trimmed}>
              <Icons.SendHorizontal aria-hidden className="rtl:-scale-x-100" />
              {t("inbox.emailDraft.send")}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={approving}
            onClick={() => setEditing(true)}
          >
            <Icons.Pencil aria-hidden />
            {t("inbox.emailDraft.edit")}
          </Button>
          <Button
            type="button"
            size="xs"
            disabled={approving}
            onClick={() => send()}
          >
            <Icons.Check aria-hidden />
            {t("inbox.emailDraft.approve")}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Why a WhatsApp reply was not delivered, and a retry when it can help. */
function FailureDetails({
  message,
  whatsapp,
  retrying,
  onRetry,
}: {
  message: InboxMessage;
  whatsapp: WhatsAppThreadInfo;
  retrying: boolean;
  onRetry?: (acceptDuplicateRisk: boolean) => void;
}) {
  const { t } = useTranslation("dashboard");
  const reason = failureReasonKey(deliveryErrorCode(message.metadata));
  const retry = onRetry ? retryActionFor(message, whatsapp) : "none";
  const retryButton = (
    <Button type="button" size="xs" variant="outline" disabled={retrying}>
      <Icons.RotateCcw aria-hidden className="rtl:-scale-x-100" />
      {t("inbox.failure.retry")}
    </Button>
  );

  return (
    <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
      <p role="note" className="text-destructive">
        {t(`inbox.failure.reasons.${reason}`)}
      </p>
      {retry === "retry" ? (
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={retrying}
          onClick={() => onRetry?.(false)}
        >
          <Icons.RotateCcw aria-hidden className="rtl:-scale-x-100" />
          {t("inbox.failure.retry")}
        </Button>
      ) : retry === "confirm" ? (
        <ConfirmAction
          trigger={retryButton}
          title={t("inbox.failure.confirmTitle")}
          description={t("inbox.failure.confirmDescription")}
          confirmLabel={t("inbox.failure.confirmRetry")}
          pending={retrying}
          onConfirm={() => onRetry?.(true)}
        />
      ) : null}
    </div>
  );
}
