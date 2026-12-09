"use client";

import { useQuery } from "@tanstack/react-query";
import {
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Button } from "@workspace/ui-web/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@workspace/ui-web/dropdown-menu";
import { Icons } from "@workspace/ui-web/icons";
import { Textarea } from "@workspace/ui-web/textarea";
import { toast } from "@workspace/ui-web/toast";

import { inbox } from "../lib/api";
import {
  insertCannedReply,
  matchCannedReplies,
  slashTokenAt,
} from "../lib/canned";
import { composerModeFor, replyAccessFor } from "../lib/state";
import { CannedPicker, cannedOptionId } from "./canned-picker";
import { CollisionNotice } from "./collision-notice";
import { ManageCannedDialog } from "./manage-canned-dialog";

import type { CannedReply, SlashToken } from "../lib/canned";
import type { ConversationStatus, WhatsAppThreadInfo } from "../lib/state";

const MAX_LENGTH = 4000;

const BLOCKED_KEY = {
  blocked_ai: "blockedAi",
  blocked_closed: "blockedClosed",
  blocked_external: "blockedExternal",
  blocked_chatwoot: "blockedChatwoot",
} as const;

/** What the keyboard shortcuts (`r`, `n`) can ask of the composer. */
export interface ComposerHandle {
  /** False when a free-form reply is not possible right now. */
  focusReply: () => boolean;
  focusNote: () => boolean;
}

export function Composer({
  organizationId,
  canManage,
  status,
  channel,
  whatsapp,
  isSending,
  canTranslate = false,
  onSend,
  templateComposer,
  handleRef,
  onTyping,
  collision = false,
  onReviewCollision,
}: {
  organizationId: string;
  /** Admins and owners may manage canned replies from the picker. */
  canManage: boolean;
  status: ConversationStatus;
  /** The thread's channel: Chatwoot threads are answered in Chatwoot. */
  channel?: string;
  whatsapp?: WhatsAppThreadInfo | null;
  isSending: boolean;
  /** Auto-translate is on for this member (issue #516): offer it on replies. */
  canTranslate?: boolean;
  /** Resolves when the message is stored, so the draft is only then cleared. */
  onSend: (input: {
    content: string;
    internal: boolean;
    translate: boolean;
    acceptCollision?: boolean;
  }) => Promise<unknown>;
  /** Shown instead of the reply box when the WhatsApp window has closed. */
  templateComposer?: React.ReactNode;
  handleRef?: React.Ref<ComposerHandle>;
  /** Each keystroke in a reply, for the typing indicator (issue #517). */
  onTyping?: () => void;
  /** Someone else replied since the thread opened: the reply waits. */
  collision?: boolean;
  onReviewCollision?: () => void;
}) {
  const { t } = useTranslation("dashboard");
  // Separate drafts: a private note must never carry over into a public reply.
  const [drafts, setDrafts] = useState({ reply: "", note: "" });
  const [note, setNote] = useState(false);
  // On by default once translation runs for this member; notes never are.
  const [translateReply, setTranslateReply] = useState(true);
  const translate = canTranslate && translateReply && !note;
  const mode = note ? "note" : "reply";
  const draft = drafts[mode];
  const hintId = useId();
  const listId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const access = replyAccessFor(status, channel);
  const blocked =
    access === "blocked_ai" ||
    access === "blocked_closed" ||
    access === "blocked_external" ||
    access === "blocked_chatwoot";
  const disabled = !note && blocked;
  // Outside the WhatsApp 24h window only an approved template can be sent.
  const templateOnly =
    !note && !blocked && composerModeFor(whatsapp) === "template";
  const content = draft.trim();
  const canSend = !disabled && !isSending && content.length > 0;

  // Canned replies: a `/word` at the caret opens the picker.
  const [caret, setCaret] = useState(0);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const [manageOpen, setManageOpen] = useState(false);
  // The picker opened from its toolbar button: nothing is written to the
  // draft, so closing it leaves the draft exactly as it was.
  const [browsing, setBrowsing] = useState(false);
  const pendingCaret = useRef<number | null>(null);
  const canPick = !disabled && !templateOnly && !isSending;
  const slash = canPick ? slashTokenAt(draft, caret) : null;
  const token: SlashToken | null =
    slash ??
    (canPick && browsing ? { start: caret, query: "", virtual: true } : null);
  const pickerOpen =
    token !== null && (slash === null || dismissedAt !== token.start);
  const cannedQuery = useQuery({
    ...inbox.queries.cannedResponses(organizationId),
    enabled: pickerOpen,
  });
  const matches = useMemo(
    () =>
      matchCannedReplies(
        cannedQuery.data?.cannedResponses ?? [],
        token?.query ?? "",
      ),
    [cannedQuery.data, token?.query],
  );
  const activeIndex = Math.min(active, Math.max(matches.length - 1, 0));
  // Replies already loaded stay usable if a later refresh fails.
  const showList =
    pickerOpen && cannedQuery.data !== undefined && matches.length > 0;

  // Put the caret after an inserted reply once React has written the value.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (el && pendingCaret.current !== null) {
      el.setSelectionRange(pendingCaret.current, pendingCaret.current);
      pendingCaret.current = null;
    }
  });

  const setDraft = (value: string, nextCaret: number) => {
    setDrafts((d) => ({ ...d, [mode]: value }));
    setCaret(nextCaret);
    setActive(0);
    setBrowsing(false);
    if (slashTokenAt(value, nextCaret) === null) setDismissedAt(null);
  };

  const pick = (reply: CannedReply) => {
    if (!token) return;
    // Browsing inserts at the caret, apart from the words before it.
    const before = draft.slice(0, caret);
    const body =
      slash === null && before && !/\s$/.test(before)
        ? ` ${reply.body}`
        : reply.body;
    const next = insertCannedReply(draft, token, caret, body);
    // Never cut the draft: say why nothing was inserted and keep it as is.
    if (next.value.length > MAX_LENGTH) {
      toast.add({ title: t("inbox.canned.tooLong"), type: "error" });
      textareaRef.current?.focus();
      return;
    }
    pendingCaret.current = next.caret;
    setDraft(next.value, next.caret);
    textareaRef.current?.focus();
  };

  // Keyboard shortcuts `r` and `n` focus the reply box or the note box.
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    if (focusTick > 0) textareaRef.current?.focus();
  }, [focusTick]);
  useImperativeHandle(
    handleRef,
    () => ({
      focusReply: () => {
        // Judged on the thread, not on the mode the box is in right now.
        if (blocked || composerModeFor(whatsapp) === "template") return false;
        setNote(false);
        setFocusTick((n) => n + 1);
        return true;
      },
      focusNote: () => {
        setNote(true);
        setFocusTick((n) => n + 1);
        return true;
      },
    }),
    [blocked, whatsapp],
  );

  // For people without a `/` key at hand (touch keyboards, other layouts).
  const openPicker = () => {
    const at = textareaRef.current?.selectionStart ?? draft.length;
    setCaret(at);
    // A dismissed `/word` at the caret comes back; otherwise browse the list.
    if (slashTokenAt(draft, at)) setDismissedAt(null);
    else setBrowsing(true);
    textareaRef.current?.focus();
  };

  const hint = note
    ? t("inbox.composer.noteHint")
    : blocked
      ? `${t(`inbox.composer.${BLOCKED_KEY[access]}`)} ${t("inbox.composer.blockedNoteOnly")}`
      : access === "takeover"
        ? t("inbox.composer.takeoverHint")
        : translate
          ? t("inbox.translation.replyHint")
          : null;

  const submit = async ({ acceptCollision = false } = {}) => {
    if (!canSend) return;
    try {
      await onSend({
        content,
        internal: note,
        translate,
        ...(acceptCollision ? { acceptCollision } : {}),
      });
      // Clear only what was sent; the field is read-only while sending.
      setDrafts((d) => (d[mode] === draft ? { ...d, [mode]: "" } : d));
    } catch {
      // The draft stays so nothing typed is lost; the error toast explains.
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (pickerOpen) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (matches.length === 0) return;
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        setActive((activeIndex + step + matches.length) % matches.length);
        return;
      }
      if (e.key === "Enter" && !e.shiftKey) {
        // While the picker is open Enter never sends the draft; Shift+Enter
        // still adds a line.
        e.preventDefault();
        const reply = showList ? matches[activeIndex] : undefined;
        if (reply) pick(reply);
        return;
      }
      if (e.key === "Escape") {
        // Closes only the picker, not whatever contains the composer.
        e.preventDefault();
        e.stopPropagation();
        setBrowsing(false);
        if (slash) setDismissedAt(slash.start);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submit();
    }
  };

  // The template picker is its own form: never nest it in the reply form,
  // and never let its submit reach the reply handler.
  const Container = templateOnly ? "div" : "form";
  const noteToggle = (
    <Button
      type="button"
      size="icon-sm"
      variant="ghost"
      aria-pressed={note}
      aria-label={t("inbox.composer.noteToggle")}
      title={t("inbox.composer.noteToggle")}
      onClick={() => setNote((n) => !n)}
    >
      <Icons.StickyNote
        aria-hidden
        className={cn("size-4", note && "text-warning")}
      />
    </Button>
  );

  return (
    <>
      <Container
        // Browsing ends when focus leaves the composer and its picker, not when
        // it moves between them (Shift+Tab to "Manage replies", Retry).
        onBlur={(e: React.FocusEvent) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setBrowsing(false);
            // A typed `/word` picker closes too, so it cannot keep the inbox
            // shortcuts off after focus has moved on.
            if (slash) setDismissedAt(slash.start);
          }
        }}
        onSubmit={
          templateOnly
            ? undefined
            : (e) => {
                e.preventDefault();
                void submit();
              }
        }
        className={cn(
          "flex flex-col gap-2 border-t p-3",
          note && "bg-warning/10 border-warning/50 border-t-2",
        )}
      >
        {whatsapp?.optedOut && !note ? (
          <p role="note" className="text-muted-foreground text-xs">
            {t("inbox.composer.optedOut")}
          </p>
        ) : null}
        {templateOnly ? (
          <>
            {templateComposer}
            {/* Notes stay reachable outside the 24h window too. */}
            <div className="flex items-center gap-1">{noteToggle}</div>
          </>
        ) : (
          <>
            {collision && !note ? (
              <CollisionNotice
                busy={isSending}
                onSendAnyway={() => void submit({ acceptCollision: true })}
                onReview={() => onReviewCollision?.()}
              />
            ) : null}
            {pickerOpen && token ? (
              <CannedPicker
                listId={listId}
                status={
                  cannedQuery.data !== undefined
                    ? "ready"
                    : cannedQuery.isError
                      ? "error"
                      : "loading"
                }
                replies={matches}
                query={token.query}
                activeIndex={activeIndex}
                canManage={canManage}
                onPick={pick}
                onRetry={() => void cannedQuery.refetch()}
                onManage={() => {
                  setBrowsing(false);
                  if (slash) setDismissedAt(slash.start);
                  setManageOpen(true);
                }}
              />
            ) : null}
            <Textarea
              ref={textareaRef}
              dir="auto"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value, e.target.selectionStart);
                if (!note) onTyping?.();
              }}
              onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
              readOnly={isSending}
              onKeyDown={onKeyDown}
              disabled={disabled}
              maxLength={MAX_LENGTH}
              aria-controls={showList ? listId : undefined}
              aria-autocomplete={pickerOpen ? "list" : undefined}
              aria-activedescendant={
                showList ? cannedOptionId(listId, activeIndex) : undefined
              }
              aria-label={
                note
                  ? t("inbox.composer.noteLabel")
                  : t("inbox.composer.replyLabel")
              }
              aria-describedby={hint ? hintId : undefined}
              placeholder={
                note
                  ? t("inbox.composer.notePlaceholder")
                  : t("inbox.composer.replyPlaceholder")
              }
              className={cn(
                "max-h-40 min-h-16",
                note && "border-warning/60 border-dashed",
              )}
            />
            {hint ? (
              <p
                id={hintId}
                className={cn(
                  "min-w-0 text-xs",
                  blocked && !note
                    ? "text-foreground"
                    : "text-muted-foreground",
                )}
              >
                {hint}
              </p>
            ) : null}
            {/* One row of actions (#288): note toggle, canned replies, send —
                the same row at every size. At 390 the admin's manage action
                folds into an overflow menu instead of wrapping. */}
            <div className="flex items-center gap-1">
              {noteToggle}
              {note ? null : (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={disabled || isSending}
                  aria-label={t("inbox.canned.open")}
                  title={t("inbox.canned.open")}
                  onClick={openPicker}
                >
                  <Icons.Slash aria-hidden />
                </Button>
              )}
              {canTranslate && !note ? (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={disabled || isSending}
                  aria-pressed={translateReply}
                  aria-label={t("inbox.translation.translateReply")}
                  title={t("inbox.translation.translateReply")}
                  onClick={() => setTranslateReply((on) => !on)}
                >
                  <Icons.Languages
                    aria-hidden
                    className={cn("size-4", translateReply && "text-primary")}
                  />
                </Button>
              ) : null}
              <span className="min-w-0 flex-1" aria-hidden />
              {/* Overflow at 390 (#288): the admin actions that fold into one
                  menu below `sm`, so the action row itself never wraps. Wider
                  screens reach manage from the canned picker instead. */}
              {canManage ? (
                <span className="hidden max-sm:block">
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t("inbox.actions.more")}
                        >
                          <Icons.Ellipsis aria-hidden className="size-4" />
                        </Button>
                      }
                    />
                    <DropdownMenuContent align="end" className="w-44">
                      <DropdownMenuItem onClick={() => setManageOpen(true)}>
                        <Icons.Tag aria-hidden className="size-4" />
                        {t("inbox.canned.manage")}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </span>
              ) : null}
              <Button type="submit" size="sm" disabled={!canSend}>
                <Icons.SendHorizontal
                  aria-hidden
                  className="rtl:-scale-x-100"
                />
                {note ? t("inbox.composer.addNote") : t("inbox.composer.send")}
              </Button>
            </div>
          </>
        )}
      </Container>
      {canManage ? (
        <ManageCannedDialog
          organizationId={organizationId}
          open={manageOpen}
          onOpenChange={setManageOpen}
        />
      ) : null}
    </>
  );
}
