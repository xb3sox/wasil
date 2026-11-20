"use client";
// Share page header — brand avatar, online dot, transcript download and the
// AR/EN toggle. Purely presentational: transcript + language changes are
// orchestrated by the parent.

import { CHROME } from "./chat-chrome";
import { DownloadIcon } from "./chat-icons";
import type { SharePageConfig } from "./chat-session";
import type { ChatStrings } from "./chat-session";

type Strings = ChatStrings;

export function ChatHeader({
  config,
  strings,
  rtl,
  onToggleLang,
  onDownload,
  canDownload,
}: {
  config: SharePageConfig;
  strings: Strings;
  rtl: boolean;
  onToggleLang: (next: "ar" | "en") => void;
  onDownload: () => void;
  canDownload: boolean;
}) {
  return (
    <>
      {/* ── Header ── */}
      <header className="shrink-0 bg-white">
        <div className="mx-auto flex w-full max-w-2xl items-center gap-2 px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3">
          <div
            className="flex h-10 w-10 shrink-0 select-none items-center justify-center rounded-full text-base font-bold text-white"
            style={{ backgroundColor: config.color }}
            aria-hidden
          >
            {config.avatarInitial}
          </div>
          <div className="min-w-0 flex-1">
            <p className={`truncate text-sm font-semibold ${CHROME.heading}`}>{config.displayName}</p>
            {/* WAVE-D presence honesty: the share config carries no agent
                paused-state, so the header never claims a live human presence —
                the dot is decorative brand tint, the copy is neutral AI-assisted. */}
            <p className={`flex items-center gap-1.5 text-xs ${CHROME.muted}`}>
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: config.color }}
                aria-hidden
              />
              {strings.aiAssisted}
            </p>
          </div>
          {/* Header actions — 44px (h-11) touch targets, mobile-first */}
          <button
            type="button"
            onClick={onDownload}
            disabled={!canDownload}
            aria-label={strings.saveTranscript}
            title={strings.saveTranscript}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${CHROME.muted} transition-colors ${CHROME.hover} ${CHROME.hoverMuted} disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent`}
          >
            <DownloadIcon className="h-[18px] w-[18px]" />
            <span className="sr-only">{strings.saveTranscript}</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleLang(rtl ? "en" : "ar")}
            aria-label={`${rtl ? strings.langToggleToEn : strings.langToggleToAr} — ${strings.langToggle}`}
            title={strings.langToggle}
            className={`flex h-11 min-w-11 shrink-0 items-center justify-center rounded-full px-2.5 text-xs font-semibold ${CHROME.secondary} transition-colors ${CHROME.hover} ${CHROME.hoverMuted}`}
          >
            {/* WAVE-D: the target-language self-name comes from the dict
                (share.langToggleToAr / share.langToggleToEn) — no hardcode. */}
            {rtl ? strings.langToggleToEn : strings.langToggleToAr}
          </button>
        </div>
        <div className="h-1 w-full" style={{ backgroundColor: config.color }} aria-hidden />
      </header>
    </>
  );
}
