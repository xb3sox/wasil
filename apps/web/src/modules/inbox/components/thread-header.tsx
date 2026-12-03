"use client";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Button, buttonVariants } from "@workspace/ui-web/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@workspace/ui-web/dropdown-menu";
import { Icons } from "@workspace/ui-web/icons";

import { TurboLink as Link } from "~/modules/common/turbo-link";

import { actionsFor, contactLabel } from "../lib/state";
import { CONTACT_PANEL_ID } from "./contact-panel";
import { ChannelIcon, HandlingBadge } from "./conversation-meta";
import { ThreadLabels } from "./thread-labels";

import type { HandoffAction } from "../lib/api";
import type { ConversationSummary } from "../lib/types";

/** `focusableWhenDisabled` keeps focus on a button that just became inert, but
 * the base button only styles the native `disabled` attribute. */
const disabledStyle =
  "data-disabled:pointer-events-none data-disabled:opacity-50";

export function ThreadHeader({
  organizationId,
  canManage,
  conversation,
  currentUserId,
  backHref,
  busy,
  titleRef,
  panelOpen,
  onTogglePanel,
  onOpenSheet,
  onAction,
  onAssignMe,
}: {
  organizationId: string;
  canManage: boolean;
  /** Whether the inline contact panel (wide screens) is open. */
  panelOpen: boolean;
  onTogglePanel: () => void;
  onOpenSheet: () => void;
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

  /* The mobile row (#288): one visible action — the highest-priority one
   * this state allows, in the same order and variants as the inline row —
   * and the rest in an overflow menu, so the header never wraps to two
   * rows at 390. */
  const mobileActions: {
    key: string;
    label: string;
    icon: React.ReactNode;
    action: () => void;
  }[] = [
    actions.takeover && assignedToMe
      ? null
      : actions.takeover
        ? {
            key: "takeover",
            label: t("inbox.actions.takeover"),
            icon: <Icons.Headset aria-hidden />,
            action: () => onAction("takeover"),
          }
        : null,
    actions.resumeAi
      ? {
          key: "resume-ai",
          label: t("inbox.actions.resumeAi"),
          icon: <Icons.Bot aria-hidden />,
          action: () => onAction("resume-ai"),
        }
      : null,
    actions.resolve
      ? {
          key: "resolve",
          label: t("inbox.actions.resolve"),
          icon: <Icons.CircleCheck aria-hidden />,
          action: () => onAction("resolve"),
        }
      : null,
    actions.reopen
      ? {
          key: "reopen",
          label: t("inbox.actions.reopen"),
          icon: <Icons.Undo2 aria-hidden />,
          action: () => onAction("reopen"),
        }
      : null,
    !assignedToMe
      ? {
          key: "assign-me",
          label: t("inbox.actions.assignMe"),
          icon: <Icons.UserCheck aria-hidden />,
          action: onAssignMe,
        }
      : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);
  const mobileFirst = mobileActions[0];
  const mobileOverflow = mobileActions.slice(1);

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
            <HandlingBadge status={conversation.status} />
          </div>
        </div>
        {/* Wide screens toggle the inline panel; narrower ones open a sheet. */}
        <Button
          variant="ghost"
          size="icon-sm"
          className="2xl:hidden"
          aria-label={t("inbox.contact.toggle")}
          aria-haspopup="dialog"
          onClick={onOpenSheet}
        >
          <Icons.UserRound aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="max-2xl:hidden"
          aria-label={t("inbox.contact.toggle")}
          aria-expanded={panelOpen}
          aria-controls={CONTACT_PANEL_ID}
          onClick={onTogglePanel}
        >
          <Icons.PanelRight aria-hidden className="rtl:-scale-x-100" />
        </Button>
      </div>
      <ThreadLabels
        organizationId={organizationId}
        conversation={conversation}
        canManage={canManage}
      />
      {/* Phones (#288) keep the actions to one row: below `sm` the first
          applicable action is inline and the rest fold into an overflow
          menu; `sm`–`lg` shows only the applicable actions; from `lg` every
          action stays visible (disabled when it does not apply). A button
          that stops applying while focused stays until focus leaves it, so
          focus is never dropped. */}
      <div
        role="group"
        aria-label={t("inbox.actionsLabel")}
        className="flex items-center gap-2"
      >
        {mobileFirst ? (
          <span className="flex items-center gap-2 sm:hidden">
            <Button
              size="sm"
              disabled={busy}
              onClick={mobileFirst.action}
            >
              {mobileFirst.icon}
              {mobileFirst.label}
            </Button>
            {mobileOverflow.length > 0 ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      size="icon-sm"
                      variant="outline"
                      aria-label={t("inbox.actions.more")}
                      disabled={busy}
                    >
                      <Icons.Ellipsis aria-hidden className="size-4" />
                    </Button>
                  }
                />
                <DropdownMenuContent align="start" className="w-44">
                  {mobileOverflow.map((item) => (
                    <DropdownMenuItem key={item.key} onClick={item.action}>
                      {item.icon}
                      {item.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </span>
        ) : null}
        <Button
          size="sm"
          focusableWhenDisabled
          className={cn(
            disabledStyle,
            "max-sm:hidden",
            !actions.takeover && "max-lg:not-focus:hidden",
          )}
          disabled={busy || !actions.takeover}
          onClick={() => onAction("takeover")}
        >
          <Icons.Headset aria-hidden />
          {t("inbox.actions.takeover")}
        </Button>
        <Button
          size="sm"
          focusableWhenDisabled
          className={cn(
            disabledStyle,
            "max-sm:hidden",
            !actions.resumeAi && "max-lg:not-focus:hidden",
          )}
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
          className={cn(
            disabledStyle,
            "max-sm:hidden",
            !actions.resolve && "max-lg:not-focus:hidden",
          )}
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
          className={cn(
            disabledStyle,
            "max-sm:hidden",
            !actions.reopen && "max-lg:not-focus:hidden",
          )}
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
          className={cn(
            disabledStyle,
            "max-sm:hidden",
            assignedToMe && "max-lg:not-focus:hidden",
          )}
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
