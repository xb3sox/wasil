"use client";
// Share page message list — MessageScroller block with user/assistant/system
// bubbles, per-message timestamps, CSAT thumbs and the prompt starters.
// Follow/jump and sending live in the parent.

import {
  MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem,
  MessageScrollerProvider, MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Marker, MarkerContent } from "@/components/ui/marker";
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
  onRate,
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
  onRate: (msgKey: string, serverId: string, rating: "UP" | "DOWN") => void;
  onSend: (text: string) => void;
  showSuggestions: boolean;
}) {
  // Muted per-message clock — null for pending/local rows without a server ts.
  const timeOf = (m: ChatMsg) => {
    const time = formatMsgTime(m.createdAt, rtl);
    return time ? (
      <span className={`px-1 text-2xs leading-none ${CHROME.placeholder}`} dir="auto">
        {time}
      </span>
    ) : null;
  };

  return (
    <>
      {/* ── Messages — MessageScroller owns follow + jump-to-latest ── */}
      <MessageScrollerProvider autoScroll defaultScrollPosition="end">
        <MessageScroller className="h-auto min-h-0 flex-1">
          <MessageScrollerViewport className="overscroll-contain">
            <MessageScrollerContent
              className="mx-auto flex w-full max-w-2xl flex-col gap-2 px-4 py-4"
              aria-label={config.displayName}
            >
              {messages.map((m) => (
                <MessageScrollerItem key={m.key} messageId={m.key}>
                {m.role === "user" ? (
                  <div className="flex flex-col items-end gap-0.5">
                    <Bubble align="end" variant="outline" className="max-w-[85%] border-none shadow-none">
                      <BubbleContent
                        className="rounded-2xl px-4 py-2.5 text-sm leading-relaxed text-white"
                        style={{ backgroundColor: config.color }}
                      >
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
                  <div className="flex flex-col items-start">
                    <Bubble align="start" variant="outline" className="max-w-[85%] border-none shadow-none">
                      <BubbleContent
                        className={`rounded-2xl border px-4 py-2.5 text-sm leading-relaxed ${CHROME.heading}`}
                        style={{ backgroundColor: assistantTint, borderColor: assistantBorder }}
                      >
                        {m.pending && !m.content ? (
                          <>
                            <TypingDots color={config.color} />
                            <span className="sr-only">{strings.thinking}</span>
                          </>
                        ) : (
                          // Agent copy is markdown-authored (GFM) — rendered,
                          // not shown raw. Streaming tail re-renders per delta;
                          // react-markdown's parse is cheap at chat scale.
                          <div dir="auto" className="break-words">
                            <Markdown content={m.content} onDark={false} />
                          </div>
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
                          className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors disabled:cursor-default sm:h-9 sm:w-9 ${
                            m.rating === "UP" ? CHROME.onBrand : `${CHROME.placeholder} ${CHROME.hover} ${CHROME.hoverSecondary}`
                          }`}
                          style={m.rating === "UP" ? { backgroundColor: config.color } : undefined}
                        >
                          <ThumbIcon className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={strings.rateDown}
                          title={strings.rateDown}
                          disabled={!!m.rating}
                          aria-pressed={m.rating === "DOWN"}
                          onClick={() => onRate(m.key, m.serverId!, "DOWN")}
                          className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors disabled:cursor-default sm:h-9 sm:w-9 ${
                            m.rating === "DOWN" ? CHROME.onBrand : `${CHROME.placeholder} ${CHROME.hover} ${CHROME.hoverSecondary}`
                          }`}
                          style={m.rating === "DOWN" ? { backgroundColor: config.color } : undefined}
                        >
                          <ThumbIcon down className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
                </MessageScrollerItem>
              ))}

              {/* Prompt starters (Chatbase parity) — before the first user message */}
              {showSuggestions && config.suggestedPrompts.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-2">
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
