"use client";
// Playground — live testing panel that streams agent replies (SSE).
import * as React from "react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { streamChat, sseErrorMessage } from "@/lib/api";
import type { Citation } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ChatBubble, TypingDots } from "@/components/shared/chat-bubble";
import {
  MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem,
  MessageScrollerProvider, MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { EmptyState } from "@/components/shared/ui-bits";
import { Copy, RefreshCw, RotateCcw, SendHorizontal, Sparkles, Square } from "lucide-react";

interface PgMessage {
  id: string;
  senderType: "VISITOR" | "AI" | "SYSTEM";
  content: string;
  citations?: Citation[];
  /** ISSUE-127 C3 (2026-11-22): defensive away-flow mark (engine meta.away) —
   * the regenerate affordance hides on it. Never set for PLAYGROUND today
   * (see the meta handler). */
  away?: boolean;
}

let seq = 0;
const nextId = () => `pg-${Date.now().toString(36)}-${seq++}`;

/** The last visitor text still on screen — the turn `regenerate` re-runs. */
function lastVisitorTurn(msgs: PgMessage[]): string | null {
  for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].senderType === "VISITOR") return msgs[i].content;
  return null;
}

export function Playground({
  agentId,
  agentName,
  greeting,
  compact = false,
  headerExtra,
}: {
  agentId: string;
  agentName?: string;
  greeting?: string | null;
  compact?: boolean;
  /** Optional node rendered at the end of the header row (e.g. the wizard's live-preview badge). */
  headerExtra?: React.ReactNode;
}) {
  const { t } = useI18n();

  const [messages, setMessages] = React.useState<PgMessage[]>([]);
  const [input, setInput] = React.useState("");
  const [streaming, setStreaming] = React.useState(false);
  const [streamText, setStreamText] = React.useState("");
  const conversationRef = React.useRef<string | null>(null);
  const cancelRef = React.useRef<(() => void) | null>(null);
  const inputRef = React.useRef<HTMLTextAreaElement | null>(null);
  // Terminal-state guard shared by commit() and stop() — a `done` event that
  // races the abort must never double-commit the partial reply.
  const finishedRef = React.useRef(false);
  // ISSUE-127 C3 (2026-11-22): id of the trailing AI message the CURRENT
  // stream replaces (regeneration); null for normal sends. Lives in a ref
  // because commit() and stop() read it from different scopes.
  const replaceIdRef = React.useRef<string | null>(null);

  React.useEffect(() => () => cancelRef.current?.(), []);

  // Stick-to-bottom / stream-follow / jump-to-latest are owned by
  // MessageScroller (autoScroll + defaultScrollPosition="end") — the
  // hand-rolled stickRef/scrollTop logic is gone (ISSUE-044).

  // Auto-resize keyed on the VALUE, not the native input event: suggestion
  // chips set the textarea programmatically (no input event fires), which
  // used to leave a wrapped suggestion clipped to one row.
  React.useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [input]);

  /** One SSE turn for both composer paths. `replaceId` marks a regeneration
   * (ISSUE-127 C3): the visitor row is NOT duplicated — the text is already
   * on screen — and the trailing AI message it names stays visible while the
   * new stream runs; commit()/stop() swap it in place once the stream lands. */
  const runTurn = (text: string, replaceId?: string) => {
    if (!text || streaming) return;
    replaceIdRef.current = replaceId ?? null;
    if (!replaceId) {
      setInput("");
      setMessages((m) => [...m, { id: nextId(), senderType: "VISITOR", content: text }]);
    }
    setStreaming(true);
    setStreamText("");
    finishedRef.current = false;
    let acc = "";
    let citations: Citation[] | undefined;
    let away = false;
    const commit = (finalText: string) => {
      if (finishedRef.current) return; // done/end/error/stop are terminal — never double-commit
      finishedRef.current = true;
      const rid = replaceIdRef.current;
      replaceIdRef.current = null;
      setMessages((m) => {
        if (rid) {
          // Regeneration landed — swap the stale reply in place (same id, so
          // its React key and scroll slot survive). An empty new stream keeps
          // the old reply rather than deleting it.
          return finalText
            ? m.map((x) => (x.id === rid ? { ...x, content: finalText, citations, away } : x))
            : m;
        }
        return finalText ? [...m, { id: nextId(), senderType: "AI", content: finalText, citations, away }] : m;
      });
      setStreamText("");
      setStreaming(false);
    };
    cancelRef.current = streamChat(`/api/agents/${agentId}/playground`, { message: text, conversationId: conversationRef.current }, (evt) => {
      if (evt.type === "meta") {
        const cid = evt.conversationId ?? evt.conversation_id;
        if (typeof cid === "string" && cid) conversationRef.current = cid;
        const src = evt.sources ?? evt.citations;
        if (Array.isArray(src)) citations = src as Citation[];
        // ISSUE-127 C3 (2026-11-22): defensive meta.away. The away flow is
        // deliberately NOT gated for PLAYGROUND (chat-engine's isSandbox
        // bypasses the business-hours gate) and its SSE path emits no meta
        // event anyway, so this never fires today. Wired regardless: if that
        // exemption ever changes, the regenerate affordance must hide on
        // away replies (re-running an out-of-hours notice is meaningless).
        if (evt.away === true) away = true;
      } else if (evt.type === "delta") {
        acc += String(evt.text ?? evt.delta ?? "");
        setStreamText(acc);
      } else if (evt.type === "done") {
        const finalText =
          acc.trim() ||
          (typeof evt.message === "string" ? evt.message.trim() : "") ||
          (typeof evt.content === "string" ? evt.content.trim() : "");
        commit(finalText);
      } else if (evt.type === "end") {
        // Stream ended without an explicit done — commit whatever accumulated.
        commit(acc.trim());
      } else if (evt.type === "error") {
        finishedRef.current = true;
        // A regeneration that died mid-stream leaves the stale reply in
        // place — the retry never landed; only toast + SYSTEM row join (C3).
        replaceIdRef.current = null;
        // Localize by code — the engine's message strings are Arabic-only and
        // leaked into the EN UI (paused agent / quota / human-handling paths).
        const msg = sseErrorMessage(evt.code, typeof evt.message === "string" ? evt.message : undefined);
        toast.error(t("common.error"), { description: msg });
        setMessages((m) => [...m, { id: nextId(), senderType: "SYSTEM", content: msg }]);
        setStreamText("");
        setStreaming(false);
      }
    });
  };

  const send = (raw?: string) => runTurn((raw ?? input).trim());

  /** ISSUE-127 C3 (2026-11-22) — regenerate the last reply (chat-03 pattern).
   * The playground route has NO regenerate flag (its schema is message +
   * conversationId and only APPENDS turns), so the honest approach re-sends
   * the last visitor text as a NEW turn: the server-side history grows by
   * one user/assistant pair, while the UI skips the duplicate visitor
   * bubble and swaps the trailing reply in place once the new stream lands
   * (see runTurn/commit). */
  const regenerate = () => {
    if (streaming) return;
    const last = messages[messages.length - 1];
    if (!last || last.senderType !== "AI" || last.away) return;
    const text = lastVisitorTurn(messages);
    if (text) runTurn(text, last.id);
  };

  /** Stop mid-stream: abort the SSE and keep whatever already streamed as the AI reply. */
  const stop = () => {
    if (!streaming || finishedRef.current) return;
    finishedRef.current = true;
    cancelRef.current?.();
    cancelRef.current = null;
    const rid = replaceIdRef.current;
    replaceIdRef.current = null;
    if (streamText.trim()) {
      setMessages((m) =>
        rid
          ? // Stopped regeneration: the partial replaces the stale reply
            // (citations dropped — they belong to the abandoned stream).
            m.map((x) => (x.id === rid ? { ...x, content: streamText, citations: undefined, away: undefined } : x))
          : [...m, { id: nextId(), senderType: "AI", content: streamText }],
      );
    }
    setStreamText("");
    setStreaming(false);
  };

  const reset = () => {
    cancelRef.current?.();
    cancelRef.current = null;
    conversationRef.current = null;
    replaceIdRef.current = null;
    setMessages([]);
    setStreamText("");
    setStreaming(false);
    setInput("");
    if (inputRef.current) inputRef.current.style.height = "auto";
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // isComposing guard: during Arabic/IME composition an Enter commits the
    // candidate text — it must not send the draft (same rule as the inbox).
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const copyMessage = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("common.copied"));
    } catch {
      toast.error(t("common.error"), { description: t("agents.clipboardFail") });
    }
  };

  const suggestions = [t("agents.pgSuggest1"), t("agents.pgSuggest2"), t("agents.pgSuggest3")];
  const hasGreeting = Boolean(greeting && greeting.trim());
  const showEmptyHint = !hasGreeting && messages.length === 0 && !streaming;
  // ISSUE-127 C3 (2026-11-22): the regenerate affordance rides ONLY the
  // trailing AI message, and only while the visitor turn that produced it is
  // still on screen. It stays mounted-but-disabled while the re-run streams —
  // the old reply remains readable until the new one swaps it.
  const lastMsg = messages.length ? messages[messages.length - 1] : undefined;
  const regenTargetId = lastMsg && lastMsg.senderType === "AI" && !lastMsg.away ? lastMsg.id : null;
  const showRegenerate = Boolean(regenTargetId && lastVisitorTurn(messages));

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border bg-card">
      {(agentName || !compact) && (
        <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles className="size-4 shrink-0 text-primary" aria-hidden />
            <span className="truncate text-sm font-semibold">{t("agents.pgTitle")}</span>
            {agentName ? <span className="truncate text-xs text-muted-foreground">· {agentName}</span> : null}
          </div>
          {headerExtra ? <div className="flex shrink-0 items-center gap-2">{headerExtra}</div> : null}
        </div>
      )}

      {/* Messages — MessageScroller owns scroll follow + jump-to-latest */}
      <MessageScrollerProvider autoScroll defaultScrollPosition="end">
        <MessageScroller
          className={cn(compact ? "h-[min(60dvh,420px)]" : "h-[min(60dvh,420px)] sm:h-[min(60dvh,480px)]")}
          aria-label={t("agents.pgTitle")}
        >
          <MessageScrollerViewport className="scroll-slim" aria-label={t("agents.pgTitle")} aria-live="polite">
            <MessageScrollerContent className="gap-3 p-4">
              {hasGreeting ? (
                <MessageScrollerItem messageId="greeting">
                  <ChatBubble senderType="AI" content={greeting as string} />
                </MessageScrollerItem>
              ) : null}

              {showEmptyHint ? (
                <EmptyState
                  compact
                  icon={Sparkles}
                  title={t("agents.pgEmptyTitle")}
                  description={t("agents.pgEmptyDesc")}
                  className="flex-1"
                />
              ) : null}

              {messages.map((m) =>
                m.senderType === "AI" ? (
                  <MessageScrollerItem key={m.id} messageId={m.id}>
                    {/* Per-reply affordances — ghost icons under the bubble, on the reply side. */}
                    <div className="flex flex-col items-end gap-0.5">
                      <ChatBubble senderType={m.senderType} content={m.content} citations={m.citations} />
                      <div className="flex items-center gap-1">
                        {showRegenerate && m.id === regenTargetId ? (
                          /* ISSUE-127 C3 (2026-11-22) — regenerate the last
                           * reply: icon-only native button (Enter/Space
                           * operable), disabled while the re-run streams.
                           * The RefreshCw hover rotate is the one motion
                           * addition (transition-transform) — the global
                           * prefers-reduced-motion blanket in globals.css
                           * collapses it for reduced-motion users. */
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            disabled={streaming}
                            onClick={regenerate}
                            title={t("agents.pgRegenerate")}
                            aria-label={t("agents.pgRegenerate")}
                            className="size-11 text-muted-foreground opacity-70 transition-opacity hover:text-foreground hover:opacity-100 focus-visible:opacity-100 sm:size-7"
                          >
                            <RefreshCw className="size-3 transition-transform group-hover/button:rotate-180" aria-hidden />
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-11 text-muted-foreground opacity-70 transition-opacity hover:text-foreground hover:opacity-100 focus-visible:opacity-100 sm:size-7"
                          onClick={() => void copyMessage(m.content)}
                          title={t("agents.pgCopy")}
                          aria-label={t("agents.pgCopy")}
                        >
                          <Copy aria-hidden />
                        </Button>
                      </div>
                    </div>
                  </MessageScrollerItem>
                ) : (
                  <MessageScrollerItem key={m.id} messageId={m.id}>
                    <ChatBubble senderType={m.senderType} content={m.content} citations={m.citations} />
                  </MessageScrollerItem>
                ),
              )}

              {streaming ? (
                streamText ? (
                  // Blinking caret OUTSIDE the bubble content — the old "▍"
                  // glyph was part of the streamed text (copied with it) and
                  // static. animate-pulse is reduced-motion-safe (global blanket).
                  <div className="flex items-end justify-end">
                    <ChatBubble senderType="AI" content={streamText} />
                    <span className="ms-1 mb-2 inline-block h-4 w-0.5 animate-pulse rounded-full bg-primary align-middle" aria-hidden />
                  </div>
                ) : (
                  <TypingDots label={t("agents.pgThinking")} />
                )
              ) : null}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton direction="end" endLabel={t("common.jumpToEnd")} className="size-11 sm:size-9" />
        </MessageScroller>
      </MessageScrollerProvider>

      {/* Suggestions + input */}
      <div className="border-t p-3">
        {!streaming ? (
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <span className="text-2xs text-muted-foreground">{t("agents.pgSuggestions")}:</span>
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setInput(s);
                  inputRef.current?.focus();
                }}
                className="inline-flex min-h-11 items-center justify-center rounded-full border bg-background px-2.5 py-1 text-2xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:min-h-9"
              >
                {s}
              </button>
            ))}
          </div>
        ) : null}
        <div className="flex items-end gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button type="button" variant="ghost" size="icon" onClick={reset} className="size-11 shrink-0 text-muted-foreground hover:text-foreground sm:size-9" aria-label={t("agents.pgNew")}>
                <RotateCcw aria-hidden />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t("agents.pgNew")}</TooltipContent>
          </Tooltip>
          <Textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t("agents.pgPlaceholder")}
            aria-label={t("agents.pgPlaceholder")}
            rows={1}
            className="scroll-slim min-h-9 flex-1 resize-none"
          />
          {/* ISSUE-127 C3 (2026-11-22) — submit/stop morph (AI Elements
           * PromptInput pattern): ONE button plays both roles —
           *   • ready: Send glyph, disabled while the draft is empty
           *     (unchanged rule);
           *   • submitted/streaming: `streaming` flips true the moment a turn
           *     is submitted (pre-first-delta included) — icon becomes Stop,
           *     variant goes outline, and the click routes to stop().
           *     type="button" is pinned for BOTH roles so a morphed Stop can
           *     never submit; while streaming the button is never disabled.
           *   • error: NO button state — turn errors already toast + append
           *     a SYSTEM row, and a Retry look would sit behind
           *     disabled-while-empty (the draft is cleared on submit) and
           *     never be clickable; the retry path is the regenerate
           *     affordance on the trailing reply instead.
           * The accessible name flips with the icon via aria-label
           * (pgSend/pgStop — single source); aria-pressed is deliberately
           * absent: it is an action, not a toggle. */}
          <Button
            type="button"
            variant={streaming ? "outline" : "default"}
            size="icon"
            onClick={() => (streaming ? stop() : send())}
            disabled={!streaming && !input.trim()}
            aria-label={streaming ? t("agents.pgStop") : t("agents.pgSend")}
            title={streaming ? t("agents.pgStop") : t("agents.pgSend")}
            className="size-11 shrink-0 sm:size-9"
          >
            {streaming ? <Square aria-hidden /> : <SendHorizontal className="flip-rtl" aria-hidden />}
          </Button>
        </div>
      </div>
    </div>
  );
}
