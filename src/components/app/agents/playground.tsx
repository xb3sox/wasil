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
import { Copy, RotateCcw, SendHorizontal, Sparkles, Square } from "lucide-react";

interface PgMessage {
  id: string;
  senderType: "VISITOR" | "AI" | "SYSTEM";
  content: string;
  citations?: Citation[];
}

let seq = 0;
const nextId = () => `pg-${Date.now().toString(36)}-${seq++}`;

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

  const send = (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || streaming) return;
    setInput("");
    setMessages((m) => [...m, { id: nextId(), senderType: "VISITOR", content: text }]);
    setStreaming(true);
    setStreamText("");
    finishedRef.current = false;
    let acc = "";
    let citations: Citation[] | undefined;
    const commit = (finalText: string) => {
      if (finishedRef.current) return; // done/end/error/stop are terminal — never double-commit
      finishedRef.current = true;
      setMessages((m) => (finalText ? [...m, { id: nextId(), senderType: "AI", content: finalText, citations }] : m));
      setStreamText("");
      setStreaming(false);
    };
    cancelRef.current = streamChat(`/api/agents/${agentId}/playground`, { message: text, conversationId: conversationRef.current }, (evt) => {
      if (evt.type === "meta") {
        const cid = evt.conversationId ?? evt.conversation_id;
        if (typeof cid === "string" && cid) conversationRef.current = cid;
        const src = evt.sources ?? evt.citations;
        if (Array.isArray(src)) citations = src as Citation[];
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

  /** Stop mid-stream: abort the SSE and keep whatever already streamed as the AI reply. */
  const stop = () => {
    if (!streaming || finishedRef.current) return;
    finishedRef.current = true;
    cancelRef.current?.();
    cancelRef.current = null;
    if (streamText.trim()) {
      setMessages((m) => [...m, { id: nextId(), senderType: "AI", content: streamText }]);
    }
    setStreamText("");
    setStreaming(false);
  };

  const reset = () => {
    cancelRef.current?.();
    cancelRef.current = null;
    conversationRef.current = null;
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
                    {/* Per-reply copy affordance — ghost icon under the bubble, on the reply side. */}
                    <div className="flex flex-col items-end gap-0.5">
                      <ChatBubble senderType={m.senderType} content={m.content} citations={m.citations} />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-11 text-muted-foreground opacity-70 transition-opacity hover:text-foreground hover:opacity-100 focus-visible:opacity-100 sm:size-7"
                        onClick={() => void copyMessage(m.content)}
                        title={t("agents.pgCopy")}
                        aria-label={t("agents.pgCopy")}
                      >
                        <Copy className="size-3.5" aria-hidden />
                      </Button>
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
                <RotateCcw className="size-4" aria-hidden />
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
          {streaming ? (
            // Stop affordance while streaming — outline + Square, wired to the
            // SSE cancel; the partial reply is kept as the AI message.
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={stop}
              aria-label={t("agents.pgStop")}
              title={t("agents.pgStop")}
              className="size-11 shrink-0 sm:size-9"
            >
              <Square className="size-4" aria-hidden />
              <span className="sr-only">{t("agents.pgStop")}</span>
            </Button>
          ) : (
            <Button type="button" size="icon" onClick={() => send()} disabled={!input.trim()} aria-label={t("agents.pgSend")} className="size-11 sm:size-9 shrink-0">
              <SendHorizontal className="flip-rtl size-4" aria-hidden />
              <span className="sr-only">{t("agents.pgSend")}</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
