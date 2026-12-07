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

import { actionsFor, contactLabel, threadActionLayout } from "../lib/state";
import { CONTACT_PANEL_ID } from "./contact-panel";
import { ChannelIcon, HandlingBadge } from "./conversation-meta";
import { ThreadLabels } from "./thread-labels";

import type { HandoffAction } from "../lib/api";
import type { ThreadAction } from "../lib/state";
import type { ConversationSummary } from "../lib/types";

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

  const layout = threadActionLayout(actions, assignedToMe);
  const actionItems: Record<
    ThreadAction,
    { label: string; icon: React.ReactNode; run: () => void }
  > = {
    takeover: {
      label: t("inbox.actions.takeover"),
      icon: <Icons.Headset aria-hidden />,
      run: () => onAction("takeover"),
    },
    "resume-ai": {
      label: t("inbox.actions.resumeAi"),
      icon: <Icons.Bot aria-hidden />,
      run: () => onAction("resume-ai"),
    },
    resolve: {
      label: t("inbox.actions.resolve"),
      icon: <Icons.CircleCheck aria-hidden />,
      run: () => onAction("resolve"),
    },
    reopen: {
      label: t("inbox.actions.reopen"),
      icon: <Icons.Undo2 aria-hidden />,
      run: () => onAction("reopen"),
    },
    "assign-me": {
      label: t("inbox.actions.assignMe"),
      icon: <Icons.UserCheck aria-hidden />,
      run: onAssignMe,
    },
  };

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
            <span dir="auto">{conversation.agentName}</span>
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
      {/* Thread actions (#288): one primary and at most two more inline
          (only those that apply), the rest in an overflow menu. Below `sm`
          only the primary stays inline so the row never wraps at 390. */}
      {layout.primary ? (
        <div
          role="group"
          aria-label={t("inbox.actionsLabel")}
          className="flex items-center gap-2"
        >
          <Button
            size="sm"
            disabled={busy}
            onClick={actionItems[layout.primary].run}
          >
            {actionItems[layout.primary].icon}
            {actionItems[layout.primary].label}
          </Button>
          {layout.visible.map((key) => (
            <Button
              key={key}
              size="sm"
              variant="outline"
              className="max-sm:hidden"
              disabled={busy}
              onClick={actionItems[key].run}
            >
              {actionItems[key].icon}
              {actionItems[key].label}
            </Button>
          ))}
          {layout.visible.length + layout.overflow.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t("inbox.actions.more")}
                    className={cn(layout.overflow.length === 0 && "sm:hidden")}
                    disabled={busy}
                  >
                    <Icons.Ellipsis aria-hidden className="size-4" />
                  </Button>
                }
              />
              <DropdownMenuContent align="start" className="w-44">
                {layout.visible.map((key) => (
                  <DropdownMenuItem
                    key={key}
                    className="sm:hidden"
                    onClick={actionItems[key].run}
                  >
                    {actionItems[key].icon}
                    {actionItems[key].label}
                  </DropdownMenuItem>
                ))}
                {layout.overflow.map((key) => (
                  <DropdownMenuItem key={key} onClick={actionItems[key].run}>
                    {actionItems[key].icon}
                    {actionItems[key].label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      ) : null}
      {conversation.status === "escalated" ? (
        <p className="text-muted-foreground text-xs">
          {t("inbox.externalHint")}
        </p>
      ) : null}
    </header>
  );
}
