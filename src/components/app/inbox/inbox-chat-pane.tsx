"use client";
// Inbox pane 2 — chat (header, message thread, banners, composer).
// Presentational: state/queries/mutations live in InboxView and arrive as props.

import * as React from "react";
import type { UseMutationResult, UseQueryResult } from "@tanstack/react-query";
import { errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { ConversationDTO, ConversationStatus, MessageDTO } from "@/lib/types";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowLeft, Bot, CheckCircle2, Info, MessagesSquare, MoreVertical, RotateCcw, Send,
  UserCheck, WandSparkles,
} from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import {
  MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem,
  MessageScrollerProvider, MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ChatBubble, TypingDots } from "@/components/shared/chat-bubble";
import { Avatar, destructiveDialogAction, EmptyState, ErrRetry, Spinner, StatusBadge } from "@/components/shared/ui-bits";
import { ChannelIcon, channelLabelKey, contactTitle } from "./inbox-shared";

// Composer auto-grow ceiling — 5 rows of text-sm (5 × 20px lines + 16px padding).
const COMPOSER_MAX_H = 116;

export function InboxChatPane({
  pane,
  setPane,
  selectedId,
  conv,
  convQ,
  msgsQ,
  messages,
  canAgent,
  status,
  actionMut,
  confirmDialog,
  setConfirmDialog,
  text,
  setText,
  noteMode,
  setNoteMode,
  composerRef,
  doSend,
  sendMut,
  suggestMut,
}: {
  pane: "list" | "chat" | "details";
  setPane: (p: "list" | "chat" | "details") => void;
  selectedId: string | null;
  conv: ConversationDTO | null;
  convQ: UseQueryResult<ConversationDTO, unknown>;
  msgsQ: UseQueryResult<MessageDTO[], unknown>;
  messages: MessageDTO[];
  canAgent: boolean;
  status: ConversationStatus | undefined;
  actionMut: UseMutationResult<
    ConversationDTO,
    Error,
    { id: string; action: "takeover" | "resumeAi" | "resolve" | "assign"; ok: string }
  >;
  confirmDialog: "resumeAi" | "resolve" | null;
  setConfirmDialog: React.Dispatch<React.SetStateAction<"resumeAi" | "resolve" | null>>;
  text: string;
  setText: React.Dispatch<React.SetStateAction<string>>;
  noteMode: boolean;
  setNoteMode: React.Dispatch<React.SetStateAction<boolean>>;
  composerRef: React.RefObject<HTMLTextAreaElement | null>;
  doSend: () => void;
  sendMut: UseMutationResult<MessageDTO, Error, { id: string; content: string; asNote: boolean }>;
  suggestMut: UseMutationResult<{ draft: string }, Error, string>;
}) {
  const { t } = useI18n();
  const showComposer = canAgent && status !== "RESOLVED" && status !== undefined;
  const showTakeover = canAgent && (status === "ESCALATED" || status === "AI_HANDLING");
  const showHumanActions = canAgent && status === "HUMAN_HANDLING";

  // WAVE-D: per-message copy affordance — clipboard + one shared toast copy.
  const copyMessage = async (m: MessageDTO) => {
    try {
      await navigator.clipboard.writeText(m.content);
      toast.success(t("chatfix.chat.copiedMessage"));
    } catch {
      /* clipboard unavailable — stay silent */
    }
  };

  // WAVE-D: auto-grow the composer on input, capped at 5 rows. Mirrors the
  // share page's chat-composer pattern (measure at height 0, clamp, reapply);
  // the kit's field-sizing-content covers Chromium, this covers the rest.
  React.useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, COMPOSER_MAX_H)}px`;
  }, [text, composerRef]);

  return (
    /* ── Pane 2: chat ──────────────────────────────────────────────────── */
    <section
      // md: hide the chat pane while the details sub-view is open (it takes
      // the chat's slot); lg+ keeps all three columns visible.
      className={cn(
        "min-h-0 min-w-0 flex-1 flex-col",
        pane === "chat" ? "flex" : pane === "details" ? "hidden lg:flex" : "hidden md:flex",
      )}
      aria-label={t("inbox.selectChat")}
    >
      {!selectedId ? (
        <EmptyState
          compact
          icon={MessagesSquare}
          title={t("inbox.selectChat")}
          description={t("inbox.selectChatHint")}
          className="h-full"
        />
      ) : (
        <>
          {/* Chat header */}
          <header className="flex min-h-14 items-center gap-2 border-b px-3 py-2 sm:px-4">
            {/* WAVE-D: single size band (size-11 while visible <md) — the old
                "size-11 md:hidden sm:size-9" declared conflicting widths. */}
            <Button
              variant="ghost"
              size="icon"
              className="size-11 md:hidden"
              onClick={() => setPane("list")}
              aria-label={t("inbox.backToList")}
            >
              <ArrowLeft className="flip-rtl" aria-hidden />
            </Button>
            {conv ? (
              <>
                {/* Same id-seed as the list row — one conversation keeps one
                    deterministic color across all three panes. */}
                <Avatar name={contactTitle(conv, t("inbox.guest"))} size={36} seed={conv.id} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{contactTitle(conv, t("inbox.guest"))}</div>
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <ChannelIcon channel={conv.channel} />
                    {conv.agentName ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-1.5 py-0.5">
                        <Bot className="size-3" aria-hidden />
                        {conv.agentName}
                      </span>
                    ) : (
                      <span>{t(channelLabelKey(conv.channel))}</span>
                    )}
                  </div>
                </div>
                <StatusBadge status={conv.status} />
                <div className="flex items-center gap-1.5">
                  {/* lg+ inline actions — the audited desktop layout, kept. */}
                  {showTakeover && (
                    <Button
                      size="sm"
                      className="hidden lg:inline-flex"
                      onClick={() =>
                        actionMut.mutate({ id: conv.id, action: "takeover", ok: t("inbox.toastTakenOver") })
                      }
                      disabled={actionMut.isPending}
                    >
                      <UserCheck aria-hidden />
                      {t("inbox.takeover")}
                    </Button>
                  )}
                  {showHumanActions && (
                    <div className="hidden items-center gap-1.5 lg:flex">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={actionMut.isPending}
                        onClick={() => setConfirmDialog("resumeAi")}
                      >
                        <Bot aria-hidden />
                        {t("inbox.resumeAi")}
                      </Button>
                      {/* Resolve stops AI replies permanently — confirm like resume-AI. */}
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-success"
                        disabled={actionMut.isPending}
                        onClick={() => setConfirmDialog("resolve")}
                      >
                        <CheckCircle2 aria-hidden />
                        {t("inbox.resolve")}
                      </Button>
                    </div>
                  )}
                  {/* <lg — WAVE-D: the three actions collapsed into one overflow
                      menu behind MoreVertical (they overflowed 390px headers);
                      Takeover stays primary when applicable. All actions
                      remain available in the menu. */}
                  <div className="flex items-center gap-1.5 lg:hidden">
                    {showTakeover && (
                      <Button
                        size="sm"
                        onClick={() =>
                          actionMut.mutate({ id: conv.id, action: "takeover", ok: t("inbox.toastTakenOver") })
                        }
                        disabled={actionMut.isPending}
                      >
                        <UserCheck aria-hidden />
                        {t("inbox.takeover")}
                      </Button>
                    )}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-11"
                          aria-label={t("inboxfix.moreActions")}
                        >
                          <MoreVertical aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44">
                        {showHumanActions && (
                          <>
                            <DropdownMenuItem
                              disabled={actionMut.isPending}
                              onClick={() => setConfirmDialog("resumeAi")}
                            >
                              <Bot aria-hidden />
                              {t("inbox.resumeAi")}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              disabled={actionMut.isPending}
                              className="text-success"
                              onClick={() => setConfirmDialog("resolve")}
                            >
                              <CheckCircle2 aria-hidden />
                              {t("inbox.resolve")}
                            </DropdownMenuItem>
                          </>
                        )}
                        <DropdownMenuItem onClick={() => setPane("details")}>
                          <Info aria-hidden />
                          {t("inbox.detailsBtn")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </>
            ) : convQ.isError ? (
              <div className="flex flex-1 items-center gap-2 text-sm text-destructive" role="alert">
                <AlertTriangle className="size-4 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">{errorMessage(convQ.error)}</span>
                <Button size="sm" variant="outline" onClick={() => void convQ.refetch()}>
                  {t("common.retry")}
                </Button>
              </div>
            ) : (
              <div className="flex flex-1 items-center gap-2">
                <Skeleton className="size-9 rounded-full" />
                <div className="flex flex-1 flex-col gap-1.5">
                  <Skeleton className="h-3.5 w-40" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
            )}
          </header>

          {/* Terminal-action confirms — controlled dialogs (no inline trigger):
              both the lg+ buttons and the <lg overflow menu open the SAME
              dialog, and onSettled in InboxView closes whichever is open. */}
          {conv && showHumanActions && (
            <>
              <AlertDialog
                open={confirmDialog === "resumeAi"}
                onOpenChange={(o) => setConfirmDialog(o ? "resumeAi" : null)}
              >
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t("inbox.resumeAiTitle")}</AlertDialogTitle>
                    <AlertDialogDescription>{t("inbox.resumeAiDesc")}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={(e) => {
                        // Keep the dialog open while the mutation is in flight
                        // (onSettled closes it) — no optimistic close, no double-fire.
                        e.preventDefault();
                        actionMut.mutate({ id: conv.id, action: "resumeAi", ok: t("inbox.toastResumed") });
                      }}
                      disabled={actionMut.isPending}
                    >
                      {t("inbox.resumeAi")}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <AlertDialog
                open={confirmDialog === "resolve"}
                onOpenChange={(o) => setConfirmDialog(o ? "resolve" : null)}
              >
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t("inboxfix.resolveTitle")}</AlertDialogTitle>
                    <AlertDialogDescription>{t("inboxfix.resolveDesc")}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                    <AlertDialogAction
                      className={destructiveDialogAction}
                      onClick={(e) => {
                        e.preventDefault();
                        actionMut.mutate({ id: conv.id, action: "resolve", ok: t("inbox.toastResolved") });
                      }}
                      disabled={actionMut.isPending}
                    >
                      {t("inbox.resolve")}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </>
          )}

          {/* Messages — MessageScroller owns follow + jump-to-latest */}
          <MessageScrollerProvider key={selectedId ?? "none"} autoScroll defaultScrollPosition="end">
            <MessageScroller className="min-h-0 flex-1">
              <MessageScrollerViewport
                className="scroll-slim overscroll-contain"
                role="log"
                aria-live="polite"
                aria-label={t("inbox.logLabel")}
              >
                <MessageScrollerContent className="gap-2.5 p-4">
                  {msgsQ.isLoading ? (
                    // WAVE-D: skeleton mirrors the real Message rows (avatar +
                    // bubble, alternating sides) instead of floating pills.
                    <div className="flex flex-col gap-3">
                      {Array.from({ length: 4 }).map((_, i) => {
                        const visitor = i % 2 === 0;
                        return (
                          <div
                            key={i}
                            className={cn(
                              "flex items-start gap-2",
                              visitor ? "justify-start" : "flex-row-reverse justify-end",
                            )}
                          >
                            <Skeleton
                              className={cn(
                                "mt-1 size-7 shrink-0 rounded-full",
                                !visitor && "bg-primary/10",
                              )}
                            />
                            <Skeleton className={cn("h-10 rounded-2xl", visitor ? "w-2/3" : "w-1/2")} />
                          </div>
                        );
                      })}
                    </div>
                  ) : msgsQ.isError ? (
                    // DS-03 rule: query-level failure renders the shared ErrRetry.
                    <ErrRetry onRetry={() => msgsQ.refetch()} errorMessage={errorMessage(msgsQ.error)} />
                  ) : messages.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center p-4">
                      <EmptyState icon={MessagesSquare} title={t("inbox.noMessages")} description={t("inbox.noMessagesHint")} />
                    </div>
                  ) : (
                    messages.map((m: MessageDTO) => (
                      <MessageScrollerItem key={m.id} messageId={m.id}>
                        <ChatBubble
                          senderType={m.senderType}
                          content={m.content}
                          citations={m.meta?.citations}
                          simulate={m.meta?.simulation}
                          rating={m.rating}
                          ratingNote={m.ratingNote}
                          createdAt={m.createdAt}
                          onCopy={() => void copyMessage(m)}
                        />
                      </MessageScrollerItem>
                    ))
                  )}
                  {conv?.status === "AI_HANDLING" && messages.at(-1)?.senderType === "VISITOR" && (
                    <TypingDots label={t("inbox.agentTyping")} />
                  )}
                </MessageScrollerContent>
              </MessageScrollerViewport>
              <MessageScrollerButton direction="end" className="size-11 sm:size-9" endLabel={t("common.jumpToEnd")} />
            </MessageScroller>
          </MessageScrollerProvider>

          {/* Banners */}
          {status === "RESOLVED" && (
            // WAVE-D: role="status" — passive state change, announced politely.
            <div role="status" className="flex flex-wrap items-center gap-2 border-t bg-muted/40 px-4 py-2.5">
              <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
              <span className="flex-1 text-sm">{t("inbox.resolvedBanner")}</span>
              {canAgent && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={actionMut.isPending}
                  onClick={() =>
                    selectedId &&
                    actionMut.mutate({ id: selectedId, action: "resumeAi", ok: t("inbox.toastReopened") })
                  }
                >
                  <RotateCcw aria-hidden />
                  {t("inbox.reopen")}
                </Button>
              )}
            </div>
          )}
          {status === "ESCALATED" && !canAgent && (
            // WAVE-D: role="alert" — an escalation demands attention.
            <div role="alert" className="flex items-center gap-2 border-t bg-warning/10 px-4 py-2.5 text-xs text-warning">
              <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
              {t("inbox.escalationHint")}
            </div>
          )}

          {/* Composer */}
          {showComposer && (
            <div className="flex flex-col gap-2 border-t bg-card/50 p-3">
              <div className="flex items-center gap-2">
                <Switch
                  id="inbox-note-toggle"
                  checked={noteMode}
                  onCheckedChange={setNoteMode}
                  aria-label={t("inbox.noteToggle")}
                />
                <Label
                  htmlFor="inbox-note-toggle"
                  className={cn("cursor-pointer text-xs", noteMode ? "font-medium text-foreground" : "text-muted-foreground")}
                >
                  {t("inbox.noteToggle")}
                </Label>
              </div>
              <Textarea
                ref={composerRef}
                id="inbox-composer"
                value={text}
                onChange={(e) => setText(e.target.value)}
                dir="auto"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    doSend();
                  }
                }}
                placeholder={t(noteMode ? "inbox.notePh" : "inbox.composerPh")}
                rows={2}
                className={cn(
                  "max-h-[116px] resize-none text-sm",
                  noteMode && "border-warning/60 bg-warning/10 focus-visible:ring-warning/30",
                )}
                aria-label={t(noteMode ? "inbox.notePh" : "inbox.composerPh")}
                aria-describedby="inbox-composer-hint"
              />
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span id="inbox-composer-hint" className="hidden text-3xs text-muted-foreground sm:block">
                    {t("inbox.composerHint")}
                  </span>
                  {/* WAVE-D: char counter appears past 800 chars (the inbox
                      composer has no maxLength, so the threshold is fixed). */}
                  {text.length > 800 && (
                    <span className="text-3xs tabular-nums text-muted-foreground">{text.length}</span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {/* AI-drafted reply — human-handling statuses only (409
                      otherwise); fills the composer, never auto-sends. */}
                  {(status === "HUMAN_HANDLING" || status === "ESCALATED") && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-11 text-muted-foreground hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:size-9"
                          disabled={!selectedId || (suggestMut.isPending && suggestMut.variables === selectedId)}
                          onClick={() => selectedId && suggestMut.mutate(selectedId)}
                          aria-label={t("inbox.suggestReply")}
                        >
                          {suggestMut.isPending && suggestMut.variables === selectedId ? (
                            <Spinner className="size-4" />
                          ) : (
                            <WandSparkles className="size-4" aria-hidden />
                          )}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{t("inbox.suggestReplyHint")}</TooltipContent>
                    </Tooltip>
                  )}
                  <Button
                    size="sm"
                    variant={noteMode ? "secondary" : "default"}
                    className="min-h-11 sm:min-h-8"
                    onClick={doSend}
                    disabled={!text.trim() || sendMut.isPending}
                    aria-label={t("inbox.sendAria")}
                  >
                    <Send className="flip-rtl" aria-hidden />
                    {t(noteMode ? "inbox.sendNote" : "inbox.send")}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
