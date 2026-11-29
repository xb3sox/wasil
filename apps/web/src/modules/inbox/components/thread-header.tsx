"use client";

import { useTranslation } from "@workspace/i18n";
import { Button, buttonVariants } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { TurboLink as Link } from "~/modules/common/turbo-link";

import { actionsFor, contactLabel } from "../lib/state";
import { ChannelIcon, HandlingBadge } from "./conversation-meta";

import type { HandoffAction } from "../lib/api";
import type { ConversationSummary } from "../lib/types";

/** `focusableWhenDisabled` keeps focus on a button that just became inert, but
 * the base button only styles the native `disabled` attribute. */
const disabledStyle =
  "data-disabled:pointer-events-none data-disabled:opacity-50";

export function ThreadHeader({
  conversation,
  currentUserId,
  backHref,
  busy,
  titleRef,
  onAction,
  onAssignMe,
}: {
  conversation: ConversationSummary;
  currentUserId: string | undefined;
  backHref: string;
  busy: boolean;
  titleRef: React.Ref<HTMLHeadingElement>;
  onAction: (action: HandoffAction) => void;
  onAssignMe: () => void;
}) {
  const { t } = useTranslation("dashboard");
  const actions = actionsFor(conversation.status);
  const name = contactLabel(conversation, t("inbox.guest"));
  const assignedToMe =
    !!currentUserId && conversation.assignee?.id === currentUserId;
  const assignee = conversation.assignee?.id
    ? t("inbox.assignedTo", {
        name: conversation.assignee.name ?? conversation.assignee.email,
      })
    : t("inbox.unassigned");

  return (
    <header className="flex flex-col gap-3 border-b p-3">
      <div className="flex items-center gap-2">
        <Link
          href={backHref}
          aria-label={t("inbox.back")}
          className={
            buttonVariants({ variant: "ghost", size: "icon-sm" }) + " lg:hidden"
          }
        >
          <Icons.ArrowLeft aria-hidden className="rtl:-scale-x-100" />
        </Link>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2
            ref={titleRef}
            tabIndex={-1}
            dir="auto"
            className="truncate text-base font-semibold outline-none"
          >
            {name}
          </h2>
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <ChannelIcon channel={conversation.channel} />
            <span>{conversation.agentName}</span>
            <span aria-hidden>·</span>
            <span dir="auto">{assignee}</span>
          </div>
        </div>
        <HandlingBadge status={conversation.status} />
      </div>
      <div
        role="group"
        aria-label={t("inbox.actionsLabel")}
        className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 lg:flex-wrap"
      >
        <Button
          size="sm"
          focusableWhenDisabled
          className={disabledStyle}
          disabled={busy || !actions.takeover}
          onClick={() => onAction("takeover")}
        >
          <Icons.Headset aria-hidden />
          {t("inbox.actions.takeover")}
        </Button>
        <Button
          size="sm"
          focusableWhenDisabled
          className={disabledStyle}
          variant="outline"
          disabled={busy || !actions.resumeAi}
          onClick={() => onAction("resume-ai")}
        >
          <Icons.Bot aria-hidden />
          {t("inbox.actions.resumeAi")}
        </Button>
        <Button
          size="sm"
          focusableWhenDisabled
          className={disabledStyle}
          variant="outline"
          disabled={busy || !actions.resolve}
          onClick={() => onAction("resolve")}
        >
          <Icons.CircleCheck aria-hidden />
          {t("inbox.actions.resolve")}
        </Button>
        <Button
          size="sm"
          focusableWhenDisabled
          className={disabledStyle}
          variant="outline"
          disabled={busy || !actions.reopen}
          onClick={() => onAction("reopen")}
        >
          <Icons.Undo2 aria-hidden />
          {t("inbox.actions.reopen")}
        </Button>
        <Button
          size="sm"
          focusableWhenDisabled
          className={disabledStyle}
          variant="ghost"
          disabled={busy || assignedToMe}
          onClick={onAssignMe}
        >
          <Icons.UserCheck aria-hidden />
          {t("inbox.actions.assignMe")}
        </Button>
      </div>
      {conversation.status === "escalated" ? (
        <p className="text-muted-foreground text-xs">
          {t("inbox.externalHint")}
        </p>
      ) : null}
    </header>
  );
}
