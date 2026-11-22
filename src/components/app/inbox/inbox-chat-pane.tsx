"use client";
// Inbox pane 2 — chat (header, message thread, banners, composer).
// Presentational: state/queries/mutations live in InboxView and arrive as
// props — with ONE deliberate exception (C4-b): the "load older" cursor pages
// are pane-local, because the orchestrator's query owns only the newest
// 300-message window and the two sources must merge (see the memory block
// inside the component for why a naive prepend would leak holes).

import * as React from "react";
import type { UseMutationResult, UseQueryResult } from "@tanstack/react-query";
import { api, errorMessage, type CannedResponseDTO } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { riyadhDayKey } from "@/lib/format";
import { MESSAGES_PAGE_SIZE, type ConversationDTO, type ConversationStatus, type MessageDTO } from "@/lib/types";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowLeft, Bot, CheckCircle2, History, Info, MessagesSquare, MoreVertical, RotateCcw, Send,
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
import { useCannedResponses, CannedPicker } from "./canned-picker";
import {
  ChannelBadge, DaySeparator, LabelDots, PriorityFlag, channelLabelKey, contactTitle, dayChipLabel,
} from "./inbox-shared";
import { SavedRepliesSlash, parseSlashToken, type SavedRepliesSlashHandle } from "./saved-replies-slash";

// Composer auto-grow ceiling — 5 rows of text-sm (5 × 20px lines + 16px padding).
const COMPOSER_MAX_H = 116;

// Stable id for the saved-replies listbox (the composer's aria-controls target).
const SAVED_REPLIES_LIST_ID = "inbox-saved-replies-list";

/** (createdAt, id) ascending — mirrors the messages route's total order
 * (createdAt DESC + id DESC, reversed back to chronological). ISO-8601
 * strings compare lexicographically = chronologically; the id leg is the
 * tiebreak for same-millisecond inserts (see the route's cursor note). */
function byAgeAsc(a: MessageDTO, b: MessageDTO) {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Pure fold of `items` into the per-conversation transcript memory (upsert
 *  by id). Returns the SAME state object when nothing changed so memoized
 *  consumers skip re-rendering on no-op updates. */
function foldMessages(
  prev: { convId: string | null; byId: Map<string, MessageDTO> } | null,
  convId: string,
  items: MessageDTO[],
) {
  if (!prev || prev.convId !== convId) return prev;
  const next = new Map(prev.byId);
  let mutated = false;
  for (const m of items) {
    if (next.get(m.id) !== m) {
      next.set(m.id, m);
      mutated = true;
    }
  }
  return mutated ? { convId, byId: next } : prev;
}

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
    { id: string; action: "takeover" | "resumeAi" | "resolve"; ok: string }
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
  const { t, lang } = useI18n();
  const showComposer = canAgent && status !== "RESOLVED" && status !== undefined;
  const showTakeover = canAgent && (status === "ESCALATED" || status === "AI_HANDLING");
  const showHumanActions = canAgent && status === "HUMAN_HANDLING";

  /* ── P23 — saved-replies slash menu (Chatwoot "/" trigger) ─────────────
   *
   * Armed only while the draft is EXACTLY a leading "/" token (see
   * parseSlashToken) in reply mode — note mode keeps the private composer
   * visually distinct, so no menu there. The dismissed flag is Esc's "type a
   * plain slash" ruling: it stays dismissed until the draft stops being a
   * token (cleared / spaced / picked), then re-arms for the next "/". */
  const cannedQ = useCannedResponses(showComposer);
  const cannedItems = React.useMemo(() => cannedQ.data?.cannedResponses ?? [], [cannedQ.data]);
  const slashMenuRef = React.useRef<SavedRepliesSlashHandle | null>(null);
  const [slashDismissed, setSlashDismissed] = React.useState(false);
  const [slashActiveId, setSlashActiveId] = React.useState<string | undefined>(undefined);
  const slashToken = showComposer && !noteMode ? parseSlashToken(text) : null;
  const slashArmed = slashToken !== null;
  const slashOpen = slashArmed && !slashDismissed;
  React.useEffect(() => {
    if (!slashArmed) setSlashDismissed(false);
  }, [slashArmed]);

  const pickSavedReply = (item: CannedResponseDTO) => {
    // The token IS the whole draft (parseSlashToken contract) — replace it with
    // the body and drop the caret right after the inserted text.
    setText(item.body);
    // A body that itself parses as a token ("/x", no spaces) must not reopen
    // the menu it was just picked from.
    setSlashDismissed(true);
    requestAnimationFrame(() => {
      const el = composerRef.current;
      if (!el) return;
      el.focus();
      const caret = item.body.length;
      el.setSelectionRange(caret, caret);
    });
  };

  /* ── C4-b — transcript memory + "load older" pagination ────────────────────
   *
   * The orchestrator's msgsQ owns ONLY the newest MESSAGES_PAGE_SIZE window
   * and re-fetches it on a ~4s poll. A naive [olderPages, ...window] render
   * would leak holes: each new arrival advances the window start past a
   * message that is neither in the window anymore nor in any older page —
   * it would silently vanish mid-transcript (the exact "quiet data hiding"
   * this feature fixes). So the pane folds BOTH sources into one id-keyed
   * memory: messages only ever APPEND (arrival) or PREPEND (older page),
   * never disappear, and the rendered list is the sorted memory. */
  const [memory, setMemory] = React.useState<{ convId: string | null; byId: Map<string, MessageDTO> } | null>(null);
  // Conversation switch (and first mount): fresh, empty memory for the id.
  // Declared BEFORE the fold effect so its updater always lands first.
  React.useEffect(() => {
    setMemory((prev) => (prev?.convId === selectedId ? prev : { convId: selectedId, byId: new Map() }));
  }, [selectedId]);
  // Every window poll (and refetch) folds into memory — new arrivals append,
  // refreshes identity-replace (deliveryStatus flips and the like).
  React.useEffect(() => {
    if (!selectedId || messages.length === 0) return;
    setMemory((prev) => foldMessages(prev, selectedId, messages));
  }, [messages, selectedId]);

  /* "Load older" state, scoped to the conversation it belongs to (a switch
   * orphans it until the reset below; a revisit re-arms the affordance).
   * hasMore: null = never probed — the chip then shows on the full-window
   * heuristic; once probed it is the server's exact answer. */
  const [olderState, setOlderState] = React.useState<{
    convId: string;
    loading: boolean;
    hasMore: boolean | null;
  } | null>(null);
  React.useEffect(() => {
    setOlderState(null);
  }, [selectedId]);

  // Latest selection for the async load callback — a page that lands after a
  // conversation switch must be dropped (same guard pattern as InboxView's
  // mutations).
  const selectedIdRef = React.useRef(selectedId);
  React.useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const olderInfo = olderState && olderState.convId === selectedId ? olderState : null;
  const canLoadOlder = olderInfo
    ? olderInfo.hasMore !== false // probed: exact; during the first probe the chip stays (spinner)
    : messages.length >= MESSAGES_PAGE_SIZE; // unprobed: a full window ⇒ possible older history

  /* The rendered transcript = memory values in the server's total order, so
   * prepended older pages and polled window refreshes merge without holes
   * or duplicates. Falls back to the raw window while memory re-keys on a
   * conversation switch (one render at most). */
  const transcript = React.useMemo(() => {
    if (!memory || memory.convId !== selectedId) return messages;
    const list = [...memory.byId.values()];
    if (list.length > 1) list.sort(byAgeAsc);
    return list;
  }, [memory, messages, selectedId]);

  // C4-b — fetch one page of strictly-older messages and PREPEND it. No-jump
  // is owned by MessageScrollerViewport's preserveScrollOnPrepend (its
  // MutationObserver re-anchors the first visible message after any content
  // mutation); React keys (message ids) keep the old DOM nodes stable so the
  // scroller's first-child bookkeeping sees a true prepend.
  const loadOlder = () => {
    if (!selectedId || olderInfo?.loading) return;
    const cursor = transcript[0]?.id; // the OLDEST message we hold
    if (!cursor) return;
    const convAtCall = selectedId;
    const hadMore = olderInfo?.hasMore ?? null;
    setOlderState({ convId: convAtCall, loading: true, hasMore: hadMore });
    api.conversations
      .messagesPage(convAtCall, cursor)
      .then((page) => {
        // Switched conversations mid-flight — drop the page (the memory for
        // the new conversation must not absorb the old thread's history).
        if (selectedIdRef.current !== convAtCall) return;
        setMemory((prev) => foldMessages(prev, convAtCall, page.messages));
        setOlderState({ convId: convAtCall, loading: false, hasMore: page.hasMore });
      })
      .catch((err: unknown) => {
        if (selectedIdRef.current !== convAtCall) return;
        // Keep the prior hasMore (unknown stays optimistic-true) so the chip
        // remains armed for the retry; the failure is toasted, never silent.
        setOlderState({ convId: convAtCall, loading: false, hasMore: hadMore ?? true });
        toast.error(t("common.error"), { description: errorMessage(err) });
      });
  };

  /* ISSUE-127 C1 — day separators (assistant-ui pattern): a hairline chip
     where a message opens a new Riyadh calendar day. Day-keys are immutable
     per message, so the memo keys on the transcript array alone (C4-b: the
     merged memory, not just the newest window); the LABEL (Today / Yesterday /
     date) resolves per render via dayChipLabel so a thread left open across
     local midnight stays honest. */
  const msgDays = React.useMemo(
    () => transcript.map((m) => ({ m, day: riyadhDayKey(m.createdAt) })),
    [transcript],
  );

  // WAVE-D: per-message copy affordance — clipboard + one shared toast copy.
  const copyMessage = async (m: MessageDTO) => {
    try {
      await navigator.clipboard.writeText(m.content);
      toast.success(t("chat.copiedMessage"));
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

  /* ISSUE-127 C2 — insert a canned reply at the composer caret
     (selectionStart), never append-only; focus returns to the textarea with
     the caret right after the inserted text (rAF waits for the value to
     paint before the selection lands). */
  const insertCanned = (body: string) => {
    const el = composerRef.current;
    if (!el) {
      setText(text + body);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? start;
    setText(text.slice(0, start) + body + text.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      const caret = start + body.length;
      el.setSelectionRange(caret, caret);
    });
  };

  return (
    /* ── Pane 2: chat ──────────────────────────────────────────────────── */
    <section
      // h-full: the pane root fills its slot in ALL THREE layouts (mobile
      // flex column, md–xl wrapper, xl ResizablePanel — react-resizable-panels
      // stretches the panel div, the child must claim it). md: hide the chat
      // pane while the details sub-view is open (it takes the chat's slot);
      // lg+ keeps all three columns visible.
      className={cn(
        "h-full min-h-0 min-w-0 flex-1 flex-col",
        pane === "chat" ? "flex" : pane === "details" ? "hidden lg:flex" : "hidden md:flex",
      )}
      aria-label={
        /* QA S2: the pane's accessible name must follow state — it previously
            announced the empty-state prompt ("اختر محادثة للعرض") even with a
            conversation open. Conversation name/contact when one is selected,
            the empty prompt otherwise. */
        conv ? contactTitle(conv, t("inbox.guest")) : t("inbox.selectChat")
      }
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
                  <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                    {/* P23 — omnichannel badge: the same token-tinted chip the
                        list rows + details pane render (ChannelBadge). */}
                    <ChannelBadge channel={conv.channel} />
                    {conv.agentName ? (
                      <span className="inline-flex min-w-0 items-center gap-1 truncate rounded-full bg-muted px-1.5 py-0.5">
                        <Bot className="size-3 shrink-0" aria-hidden />
                        <span className="truncate">{conv.agentName}</span>
                      </span>
                    ) : (
                      <span className="truncate">{t(channelLabelKey(conv.channel))}</span>
                    )}
                    {/* ISSUE-122: triage signals ride the header meta line too —
                        the person replying shouldn't have to open details to see
                        they're in an urgent labeled thread. */}
                    <LabelDots
                      labels={conv.labels}
                      a11y={t("inbox.labelDotsA11y", { names: (conv.labels ?? []).map((l) => l.name).join("، ") })}
                    />
                    <PriorityFlag
                      priority={conv.priority}
                      label={t("inbox.prioritySr", { name: t(`priority.${conv.priority ?? "NORMAL"}`) })}
                    />
                    {/* ISSUE-095: status rides the meta line (was a header-level
                        pill that, with the action buttons, overflowed the
                        3-pane header at 1280px — actions painted under the
                        details pane and the contact title collapsed to 0). */}
                    <span className="ms-auto shrink-0 ps-1">
                      <StatusBadge status={conv.status} />
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {/* Take over is the ONE primary inline action — it appears
                      exactly when AI is handling, so the header itself stays
                      the status cue. ISSUE-095: Resume/Resolve no longer sit
                      inline at lg+ — with the status pill they overflowed the
                      three-pane header (measured: min-content 404px vs 350px
                      pane, 54px painted beneath the details pane). They live
                      in the overflow menu below, which is now shown at ALL
                      widths — same two-click contract as before (both open
                      confirm dialogs anyway). */}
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
                // C4-b: the primitive's BUILT-IN measure-and-restore — after
                // every content mutation it re-anchors the first visible
                // message element (offsetTop captured at the previous
                // mutation) by adjusting scrollTop, so PREPENDED older pages
                // grow the transcript above without a visual jump. It defaults
                // to true; passed explicitly because this pane now RELIES on
                // it. (The Item's `scrollAnchor` prop is a different, unneeded
                // mechanism: it pins NEWLY-APPENDED/stream-turn items.)
                preserveScrollOnPrepend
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
                              // justify-start in BOTH branches — under
                              // flex-row-reverse the main-start flips to the
                              // inline END, so the staff skeleton packs on
                              // the same side as the real end-aligned rows
                              // (justify-end packed it at the start side).
                              "flex items-start gap-2",
                              visitor ? "justify-start" : "flex-row-reverse justify-start",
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
                    msgDays.map(({ m, day }, i) => (
                      <React.Fragment key={m.id}>
                        {/* ISSUE-127 C1 — separator only BETWEEN clusters (i > 0)
                            whose Riyadh day-keys differ; it labels the cluster
                            that FOLLOWS it. Sibling of the MessageScrollerItem —
                            the scroller's content slot is a plain flex-col, so a
                            Fragment-wrapped pair renders as two rows. */}
                        {i > 0 && day !== msgDays[i - 1].day ? (
                          <DaySeparator label={dayChipLabel(day, lang, t)} />
                        ) : null}
                        <MessageScrollerItem messageId={m.id}>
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
                      </React.Fragment>
                    ))
                  )}
                  {conv?.status === "AI_HANDLING" && transcript.at(-1)?.senderType === "VISITOR" && (
                    <TypingDots label={t("inbox.agentTyping")} />
                  )}
                </MessageScrollerContent>
              </MessageScrollerViewport>
              {/* C4-b — "load older" affordance: a quiet ghost chip pinned to
                  the transcript top while older history may exist. Overlay,
                  NOT in-flow: content children stay untouched so the
                  scroller's first-child prepend bookkeeping stays honest, and
                  its own mount/unmount can never shift the transcript. */}
              {canLoadOlder && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={loadOlder}
                  disabled={olderInfo?.loading}
                  aria-busy={olderInfo?.loading || undefined}
                  // Centered via the same logical start-1/2 + RTL translate
                  // grammar as the kit's scroll button and the dialogs. Fixed
                  // height per breakpoint — the spinner↔icon swap causes no
                  // size change (and as an overlay there is no layout to shift).
                  className="absolute top-2 start-1/2 z-10 h-11 -translate-x-1/2 rounded-full border border-border/60 bg-background/85 px-4 text-2xs font-medium text-muted-foreground shadow-sm backdrop-blur hover:bg-muted hover:text-foreground rtl:translate-x-1/2 rtl:text-xs sm:h-9 sm:px-3.5"
                >
                  {olderInfo?.loading ? (
                    <Spinner className="size-3.5" />
                  ) : (
                    <History className="size-3.5" aria-hidden />
                  )}
                  {t("inbox.loadOlderMessages")}
                </Button>
              )}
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
                {/* QA S2: the internal-note switch is the composer's ONLY toggle
                    and its clickable area was the bare 32×18 control. The label
                    now wraps the switch with padding around it (negative margins
                    keep the row layout unchanged; min-h/min-w 44px guarantees
                    the touch target) while the switch keeps its visual size. */}
                <Label
                  htmlFor="inbox-note-toggle"
                  className={cn(
                    "flex min-h-11 min-w-11 -m-3 cursor-pointer select-none items-center gap-2 rounded-md p-3 text-xs",
                    noteMode ? "font-medium text-foreground" : "text-muted-foreground",
                  )}
                >
                  <Switch
                    id="inbox-note-toggle"
                    checked={noteMode}
                    onCheckedChange={setNoteMode}
                    aria-label={t("inbox.noteToggle")}
                  />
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
                  // P23: the slash menu drinks its navigation keys FIRST
                  // (arrows/Ctrl+N/P move, Enter/Tab pick, Esc closes) — only
                  // unconsumed keys fall through to the send binding.
                  if (slashMenuRef.current?.onKeyDown(e)) {
                    e.preventDefault();
                    return;
                  }
                  if (slashOpen && (e.key === "Enter" || e.key === "Tab")) {
                    // Menu open with nothing pickable (empty/filtered list) —
                    // never let the raw "/token" draft ship to the customer.
                    e.preventDefault();
                    return;
                  }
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
                // P23 — saved-replies listbox wiring (textbox +
                // aria-activedescendant pattern, same contract the chatcn
                // mention-menu's editor keeps; the popup portals to body, ids
                // resolve document-wide).
                aria-autocomplete={slashOpen ? "list" : undefined}
                aria-expanded={slashOpen || undefined}
                aria-controls={slashOpen ? SAVED_REPLIES_LIST_ID : undefined}
                aria-activedescendant={slashOpen ? slashActiveId : undefined}
              />
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span id="inbox-composer-hint" className="hidden text-3xs text-muted-foreground sm:block">
                    {t("inbox.composerHint")}
                    {/* P23: teach the "/" fast path — reply mode only (the
                        note composer keeps its own quieter hint). */}
                    {!noteMode ? <>{" · "}{t("inbox.slashHint")}</> : null}
                  </span>
                  {/* WAVE-D: char counter appears past 800 chars (the inbox
                      composer has no maxLength, so the threshold is fixed). */}
                  {text.length > 800 && (
                    <span className="text-3xs tabular-nums text-muted-foreground">{text.length}</span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {/* ISSUE-127 C2 — canned replies: REPLY mode only, never into
                      the private-NOTE mode (VP ruling). The button hides (not
                      merely disables) with noteMode so the note composer stays
                      visually distinct from the customer-facing one. */}
                  {!noteMode && <CannedPicker onInsert={insertCanned} />}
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
                            <WandSparkles aria-hidden />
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
              {/* P23 — the "/" saved-replies popup (portals to body, pinned to
                  this composer; see the state block near the top of the pane). */}
              <SavedRepliesSlash
                open={slashOpen}
                query={slashToken ?? ""}
                items={cannedItems}
                loading={cannedQ.isLoading}
                anchorRef={composerRef}
                listId={SAVED_REPLIES_LIST_ID}
                menuRef={slashMenuRef}
                onSelect={pickSavedReply}
                onClose={() => setSlashDismissed(true)}
                onActiveChange={setSlashActiveId}
              />
            </div>
          )}
        </>
      )}
    </section>
  );
}
