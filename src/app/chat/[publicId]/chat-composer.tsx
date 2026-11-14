"use client";
// Share page composer footer — boot-failure retry, handoff banner, error line,
// the message form and the optional branding line. Streaming and state live
// in the parent.

import * as React from "react";
import { CHROME } from "./chat-chrome";
import { SendIcon, UsersIcon } from "./chat-icons";
import type { SessionInfo, SharePageConfig } from "./chat-session";
import type { ChatStrings } from "./chat-session";

type Strings = ChatStrings;

export function ChatComposer({
  config,
  strings,
  session,
  sending,
  input,
  setInput,
  onSend,
  error,
  humanJoined,
  bootFailed,
  onRetryBoot,
  assistantTint,
  assistantBorder,
}: {
  config: SharePageConfig;
  strings: Strings;
  session: SessionInfo | null;
  sending: boolean;
  input: string;
  setInput: (value: string) => void;
  onSend: (text: string) => void;
  error: string | null;
  humanJoined: boolean;
  bootFailed: boolean;
  onRetryBoot: () => void;
  assistantTint: string;
  assistantBorder: string;
}) {
  // Auto-grow: the field tracks its content up to the reserved max-h-28
  // (112px), then scrolls internally — a long draft is never clipped to one
  // silent row.
  const taRef = React.useRef<HTMLTextAreaElement>(null);
  React.useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [input]);

  return (
    <>
      {/* ── Composer ── */}
      <footer className="shrink-0 bg-white">
        <div className="mx-auto w-full max-w-2xl px-4">
          {bootFailed ? (
            <div className="flex flex-col items-center gap-2 py-4 text-center">
              <p className={`text-sm ${CHROME.muted}`}>{strings.sessionError}</p>
              <button
                type="button"
                onClick={onRetryBoot}
                className="rounded-full px-4 py-2 text-sm font-medium text-white"
                style={{ backgroundColor: config.color }}
              >
                {strings.retry}
              </button>
            </div>
          ) : (
            <>
              {/* Handoff banner — real server signals only (see mergeThread) */}
              {humanJoined && (
                <div role="status" className="px-1 pt-2">
                  <div
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs leading-relaxed ${CHROME.body}`}
                    style={{ borderColor: assistantBorder, backgroundColor: assistantTint }}
                  >
                    <UsersIcon className="size-4 shrink-0" style={{ color: config.color }} />
                    <span>{strings.humanJoined}</span>
                  </div>
                </div>
              )}
              {error && <p className={`px-1 pt-2 text-xs ${CHROME.error}`} role="alert">{error}</p>}
              <form
                className="flex items-end gap-2 py-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void onSend(input);
                }}
              >
                <textarea
                  id="wasil-composer"
                  ref={taRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void onSend(input);
                    }
                  }}
                  placeholder={strings.inputPlaceholder}
                  aria-label={strings.messageInputLabel}
                  rows={1}
                  maxLength={2000}
                  disabled={!session || sending}
                  // Focus ring picks up the agent's brand color through the
                  // ring-color custom property — always visible, never placeholder-only.
                  className={`max-h-28 min-h-11 flex-1 resize-none rounded-2xl ${CHROME.border} ${CHROME.fieldBg} px-4 py-2.5 text-base leading-relaxed ${CHROME.heading} outline-none transition-colors placeholder:text-gray-400 ${CHROME.fieldFocus} focus:ring-2 disabled:opacity-60`}
                  style={{ "--tw-ring-color": config.color } as React.CSSProperties}
                  dir="auto"
                />
                <button
                  type="submit"
                  aria-label={strings.send}
                  disabled={!session || sending || !input.trim()}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white transition-opacity disabled:opacity-40"
                  style={{ backgroundColor: config.color }}
                >
                  <SendIcon className="size-5 flip-rtl" />
                </button>
              </form>
            </>
          )}
          {config.showBranding && (
            // F-18: gray-500 (was gray-400) meets AA contrast on the light page.
            // dir="auto": poweredBy is a localized mixed AR/Latin string — a
            // forced LTR base direction scrambled the Arabic run order.
            <p className={`pb-2 text-center text-2xs ${CHROME.muted}`} dir="auto">
              {strings.poweredBy}
            </p>
          )}
        </div>
      </footer>
    </>
  );
}
