"use client";

import { useEffect, useRef } from "react";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Button, buttonVariants } from "@workspace/ui-web/button";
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
  const actionsRef = useRef<HTMLDivElement>(null);

  // Phones hide actions that no longer apply. If the button that had focus
  // was just hidden (it did its job), keep focus in the group. Runs after
  // every render: it is two cheap DOM reads.
  useEffect(() => {
    const group = actionsRef.current;
    const active = document.activeElement;
    if (!group || !(active instanceof HTMLElement)) return;
    if (!group.contains(active) || active.offsetParent !== null) return;
    const next = Array.from(group.querySelectorAll("button")).find(
      (button) => button.offsetParent !== null,
    );
    next?.focus();
  });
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
      {/* Phones show only the actions this conversation's state allows, and
          wrap instead of scrolling sideways; wider screens keep every action
          visible (disabled when it does not apply). */}
      <div
        ref={actionsRef}
        role="group"
        aria-label={t("inbox.actionsLabel")}
        className="flex flex-wrap gap-2"
      >
        <Button
          size="sm"
          focusableWhenDisabled
          className={cn(disabledStyle, !actions.takeover && "max-sm:hidden")}
          disabled={busy || !actions.takeover}
          onClick={() => onAction("takeover")}
        >
          <Icons.Headset aria-hidden />
          {t("inbox.actions.takeover")}
        </Button>
        <Button
          size="sm"
          focusableWhenDisabled
          className={cn(disabledStyle, !actions.resumeAi && "max-sm:hidden")}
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
          className={cn(disabledStyle, !actions.resolve && "max-sm:hidden")}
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
          className={cn(disabledStyle, !actions.reopen && "max-sm:hidden")}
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
          className={cn(disabledStyle, assignedToMe && "max-sm:hidden")}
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
