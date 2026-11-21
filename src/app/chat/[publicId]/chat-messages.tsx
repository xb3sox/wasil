"use client";
// Share page message list — MessageScroller block with user/assistant/system
// bubbles, per-message timestamps, CSAT thumbs (+ inline thumbs-down note),
// and the prompt starters. Follow/jump and sending live in the parent.
// WAVE-D: viewport is an honest live log (role/aria-live/aria-busy), the user
// bubble uses the ghost Bubble variant (no outline+border-none fight), and
// streaming turns show a blinking caret after the streamed text.

import * as React from "react";
import {
  MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem,
  MessageScrollerProvider, MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Marker, MarkerContent } from "@/components/ui/marker";
import { Spinner } from "@/components/ui/spinner";
import { Markdown } from "@/components/shared/markdown";
import { CHROME } from "./chat-chrome";
import { ThumbIcon, TypingDots } from "./chat-icons";
import { formatMsgTime } from "./chat-session";
import type { ChatMsg, SharePageConfig } from "./chat-session";
import type { ChatStrings } from "./chat-session";

type Strings = ChatStrings;

export function ChatMessages({
  messages,
  config,
  strings,
  rtl,
  assistantTint,
  assistantBorder,
  sending,
  onRate,
  onNote,
  onSend,
  showSuggestions,
}: {
  messages: ChatMsg[];
  config: SharePageConfig;
  strings: Strings;
  /** Page direction — picks the timestamp locale (ar/en). */
  rtl: boolean;
  assistantTint: string;
  assistantBorder: string;
  /** True while a stream turn is in flight — drives the log's aria-busy. */
  sending: boolean;
  onRate: (msgKey: string, serverId: string, rating: "UP" | "DOWN") => void;
  /** Thumbs-down note submit — the parent posts it to the rate endpoint
   *  (which accepts an optional note) and flips noteSent on success. */
  onNote: (msgKey: string, serverId: string, note: string) => Promise<void> | void;
  onSend: (text: string) => void;
  showSuggestions: boolean;
}) {
  // Local thumbs-down drafts — client-local until submitted; on failure the
  // draft survives for a retry (the parent only flips noteSent on success).
  const [noteDrafts, setNoteDrafts] = React.useState<Record<string, string>>({});
  const [notePending, setNotePending] = React.useState<Set<string>>(new Set());

  const submitNote = (m: ChatMsg) => {
    const note = (noteDrafts[m.key] ?? "").trim();
    if (!m.serverId || !note || notePending.has(m.key)) return;
    setNotePending((s) => new Set(s).add(m.key));
    void Promise.resolve(onNote(m.key, m.serverId, note)).finally(() => {
      setNotePending((s) => {
        const next = new Set(s);
        next.delete(m.key);
        return next;
      });
    });
  };

  // Muted per-message clock — null for pending/local rows without a server ts.
  const timeOf = (m: ChatMsg) => {
    const time = formatMsgTime(m.createdAt, rtl);
    return time ? (
      <span className={`px-1 text-2xs leading-none ${CHROME.muted}`} dir="auto">
        {time}
      </span>
    ) : null;
  };

  return (
    <>
      {/* ── Messages — MessageScroller owns follow + jump-to-latest ── */}
      <MessageScrollerProvider autoScroll defaultScrollPosition="end">
        <MessageScroller className="h-auto min-h-0 flex-1">
          {/* WAVE-D: the viewport is a polite live log; aria-busy mirrors the
              widget's msg-area behavior while a stream turn is in flight. */}
          <MessageScrollerViewport
            className="overscroll-contain"
            role="log"
            aria-live="polite"
            aria-busy={sending || undefined}
          >
            <MessageScrollerContent
              className="mx-auto flex w-full max-w-2xl flex-col gap-2 px-4 py-4"
              aria-label={config.displayName}
            >
              {messages.map((m) => (
                <MessageScrollerItem key={m.key} messageId={m.key}>
                {m.role === "user" ? (
                  <div className="flex max-w-[85%] flex-col items-end gap-0.5">
                    {/* WAVE-D: variant="ghost" + chrome on the Bubble root —
                        the old outline+border-none+shadow-none combo fought
                        the variant's content styling. The ghost variant zeroes
                        BubbleContent chrome; the merchant color carries it. */}
                    <Bubble
                      align="end"
                      variant="ghost"
                      className="w-fit rounded-2xl px-4 py-2.5 text-sm leading-relaxed text-white"
                      style={{ backgroundColor: config.color }}
                    >
                      <BubbleContent>
                        <div dir="auto" className="whitespace-pre-wrap break-words">{m.content}</div>
                      </BubbleContent>
                    </Bubble>
                    {timeOf(m)}
                  </div>
                ) : m.role === "system" ? (
                  <Marker className="justify-center">
                    <MarkerContent
                      dir="auto"
                      className={`w-fit max-w-full rounded-full ${CHROME.border} ${CHROME.surfaceTranslucent} px-3.5 py-1 text-center text-2xs leading-relaxed ${CHROME.muted}`}
                    >
                      {m.content}
                    </MarkerContent>
                  </Marker>
                ) : (
                  <div className="flex max-w-[85%] flex-col items-start gap-0.5">
                    <Bubble
                      align="start"
                      variant="ghost"
                      className={`w-fit rounded-2xl border px-4 py-2.5 text-sm leading-relaxed ${CHROME.heading}`}
                      style={{ backgroundColor: assistantTint, borderColor: assistantBorder }}
                    >
                      <BubbleContent>
                        {m.pending && !m.content ? (
                          <>
                            <TypingDots color={config.color} />
                            <span className="sr-only">{strings.thinking}</span>
                          </>
                        ) : (
                          <>
                            {/* Agent copy is markdown-authored (GFM) — rendered,
                                not shown raw. Streaming tail re-renders per delta;
                                react-markdown's parse is cheap at chat scale. */}
                            <div dir="auto" className="break-words">
                              <Markdown content={m.content} onDark={false} copyCodeLabel={strings.copyCode} />
                              {/* Streaming caret — sits after the streamed text
                                  as a sibling of <Markdown> (never part of the
                                  parsed content string). */}
                              {m.pending && m.content ? (
                                <span
                                  className="ms-0.5 inline-block h-4 w-0.5 animate-pulse rounded-full bg-current align-middle"
                                  aria-hidden
                                />
                              ) : null}
                            </div>
                          </>
                        )}
                      </BubbleContent>
                    </Bubble>
                    {timeOf(m)}
                    {/* CSAT — per-message thumbs on persisted AI replies only
                        (never staff replies, mirroring the widget) */}
                    {m.serverId && !m.pending && !m.staff && (
                      <div className="mt-1 flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={strings.rateUp}
                          title={strings.rateUp}
                          disabled={!!m.rating}
                          aria-pressed={m.rating === "UP"}
                          onClick={() => onRate(m.key, m.serverId!, "UP")}
                          className={`flex size-11 items-center justify-center rounded-full transition-colors disabled:cursor-default sm:size-9 ${
                            m.rating === "UP" ? CHROME.onBrand : `${CHROME.placeholder} ${CHROME.hover} ${CHROME.hoverSecondary}`
                          }`}
                          style={m.rating === "UP" ? { backgroundColor: config.color } : undefined}
                        >
                          <ThumbIcon className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={strings.rateDown}
                          title={strings.rateDown}
                          disabled={!!m.rating}
                          aria-pressed={m.rating === "DOWN"}
                          onClick={() => onRate(m.key, m.serverId!, "DOWN")}
                          className={`flex size-11 items-center justify-center rounded-full transition-colors disabled:cursor-default sm:size-9 ${
                            m.rating === "DOWN" ? CHROME.onBrand : `${CHROME.placeholder} ${CHROME.hover} ${CHROME.hoverSecondary}`
                          }`}
                          style={m.rating === "DOWN" ? { backgroundColor: config.color } : undefined}
                        >
                          <ThumbIcon down className="size-3.5" />
                        </button>
                      </div>
                    )}
                    {/* Thumbs-down note flow — the /rate endpoint accepts an
                        optional note (verified in
                        src/app/api/widget/[publicId]/rate/route.ts), so the
                        comment posts through the same endpoint. */}
                    {m.serverId && m.rating === "DOWN" && !m.staff && !m.pending && (
                      m.noteSent ? (
                        <p className={`mt-1 text-2xs leading-relaxed ${CHROME.muted}`} dir="auto">
                          {strings.rateNoteSent}
                        </p>
                      ) : (
                        <div className="mt-1 flex w-full flex-col gap-1.5">
                          <label htmlFor={`note-${m.key}`} className={`text-2xs ${CHROME.muted}`} dir="auto">
                            {strings.rateNoteLabel}
                          </label>
                          <textarea
                            id={`note-${m.key}`}
                            value={noteDrafts[m.key] ?? ""}
                            onChange={(e) => setNoteDrafts((d) => ({ ...d, [m.key]: e.target.value }))}
                            placeholder={strings.rateNotePh}
                            rows={2}
                            maxLength={500}
                            dir="auto"
                            className={`min-h-11 w-full resize-none rounded-xl border px-3 py-2 text-base leading-relaxed outline-none ${CHROME.border} ${CHROME.fieldBg} ${CHROME.heading} ${CHROME.fieldPlaceholder} ${CHROME.fieldFocus} ${CHROME.fieldRing}`}
                          />
                          <button
                            type="button"
                            disabled={!(noteDrafts[m.key] ?? "").trim() || notePending.has(m.key)}
                            onClick={() => submitNote(m)}
                            className="flex h-9 w-fit items-center gap-2 rounded-full px-4 text-xs font-medium text-white transition-opacity disabled:opacity-40"
                            style={{ backgroundColor: config.color }}
                          >
                            {notePending.has(m.key) ? (
                              // Kit Spinner (Loader2) — the same glyph every
                              // pending button in the product shows; the old
                              // hand-rolled border-ring was the one outlier.
                              <Spinner className="size-3.5" aria-hidden />
                            ) : null}
                            {strings.send}
                          </button>
                        </div>
                      )
                    )}
                  </div>
                )}
                </MessageScrollerItem>
              ))}

              {/* Prompt starters (Chatbase parity) — before the first user message */}
              {showSuggestions && config.suggestedPrompts.length > 0 && (
                // WAVE-D: labelled group so SR users hear what the chip row is.
                <div role="group" aria-label={strings.startersLabel} className="mt-1 flex flex-wrap gap-2">
                  {config.suggestedPrompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => onSend(p)}
                      className={`rounded-full border ${CHROME.surface} px-3.5 py-2 text-start text-xs leading-relaxed ${CHROME.body} transition-colors ${CHROME.hover}`}
                      style={{ borderColor: assistantBorder }}
                      dir="auto"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              )}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton direction="end" className="size-11 sm:size-9" endLabel={strings.jumpToEnd} />
        </MessageScroller>
      </MessageScrollerProvider>
    </>
  );
}
