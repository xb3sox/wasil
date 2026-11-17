# WAVE-D — Inbox + Customer Chat modernization (work record)

Task: WAVE-D · Agent: frontend-coder · Date: 2026-11-14

## Files changed (strict ownership respected)

- `src/components/app/inbox/inbox-list-pane.tsx` — preview line (lastMessagePreview), plain ghost load-more Button (Pagination removed), sr-only status text next to the dot.
- `src/components/app/inbox/inbox-chat-pane.tsx` — <lg actions consolidated into MoreVertical DropdownMenu (lg+ layout unchanged), controlled AlertDialogs without triggers, per-message footer via ChatBubble (time + hover copy toast), banner roles (status/alert), composer (aria-describedby hint, auto-grow to 116px/5 rows, >800 char counter), back button single size band (size-11 md:hidden), Message-shaped skeleton.
- `src/components/app/inbox/inbox-details-pane.tsx` — contact email/tel links + wa.me deep link + per-value copy buttons with toast, dir="auto" on escalationReason/interest, lead Select spinner while pending, compact EmptyState idle, lead avatar seeded from contactTitle (same color as conversation avatar).
- `src/components/app/inbox/inbox-shared.tsx` — ChannelIcon Phone glyph + text-success tint for WHATSAPP/WHATSAPP_SIM; contactTitle fallback chain now contactName→title→contactPhone→guest.
- `src/components/app/inbox/lead-create-inline.tsx` — min-h-11 sm:min-h-9 inputs (h-8 dropped), autoComplete name/tel, type="tel", autofocus name on open (rAF), Cancel ghost button, Spinner on submit, PHONE_RE + 8–15 digit-count gate (kept local to this file; leads-shared untouched).
- `src/app/chat/[publicId]/chat-client.tsx` — 30s stream watchdog wired (createStreamWatchdog), poller-death state + Reconnect (bumps bootNonce), failed-input restore (lastRawRef; only when no delta streamed, avoids duplicates), light merchant color guard (hex luminance > 0.82 → 26% tint mix, #e5e7eb border, darkened 40%/#111827 mix for solid white-on-color surfaces via safeConfig), rate() accepts optional note (posts to /rate which supports it) and flips noteSent on confirmed success.
- `src/app/chat/[publicId]/chat-messages.tsx` — viewport role="log" aria-live="polite" aria-busy={sending}; user/assistant bubbles moved to variant="ghost" with chrome on the Bubble root (ghost zeroes BubbleContent chrome at higher CSS specificity, so chrome classes moved to the root); streaming caret span (outside the Markdown parse tree); starters role="group" + startersLabel; thumbs-down inline note form (local drafts, submit → onNote → /rate with note, thanks line on noteSent); Markdown gets copyCodeLabel.
- `src/app/chat/[publicId]/chat-composer.tsx` — char counter (>1800 of 2000), placeholder gray-500, footer border-t, send spinner while sending, error p id="composer-error" + textarea aria-describedby, poller-death warning strip (CHROME.warning) with Reconnect.
- `src/app/chat/[publicId]/chat-header.tsx` — presence honesty: subtitle now neutral aiAssisted copy (config exposes no paused state), dot tinted brand color (decorative), lang toggle labels from dict (langToggleToAr/ToEn).
- `src/app/chat/[publicId]/chat-icons.tsx` — Send/Download/Users are lucide-react imports (same prop signature, aria-hidden preserved); ThumbIcon untouched; TypingDots keeps global .typing-dot utilities (reduced-motion covered).
- `src/app/chat/[publicId]/chat-chrome.ts` — added `warning` slot (text-amber-700 bg-amber-50 border-amber-200) as documented fixed-light exception.
- `src/app/chat/[publicId]/chat-session.ts` — fetchThread keeps null contract, warns distinct HTTP vs network vs malformed; added createStreamWatchdog (30s, ping/stop, mirrors widget finish() settlement).
- `src/components/shared/chat-bubble.tsx` — backward-compatible additions only: optional createdAt (text-3xs tabular-nums footer via fmtRelative) + optional onCopy (hover-revealed size-7 ghost button, group-hover/message + focus-visible + hover:none kept visible); citations >3 now render an interactive "+N" chip (inboxfix.showAllCitations). NOT data-slot="message-footer" (kit couples that slot to an avatar translate hack).
- `src/components/shared/markdown.tsx` — fenced code copy button (relative wrapper + absolute top-1 end-1 chip, bg-card/80 backdrop-blur border, copied→Check 1.5s); optional copyCodeLabel prop; without provider it tracks <html lang> via MutationObserver (share page has no I18nProvider — documented).
- Dicts: `inboxfix.ts` (common.copyCode, moreActions, showAllCitations), `sharepage.ts` (aiAssisted, langToggleToAr/ToEn, startersLabel, pausedTitle, reconnect, rateNoteLabel/Ph/Sent, copyCode), `inbox.ts` / `chatfix.ts` unchanged (existing keys reused).

## Notes / honest skips

- Rate API DOES accept `note` (verified in src/app/api/widget/[publicId]/rate/route.ts) — note flow sends through it; only a confirmed POST flips noteSent.
- Watchdog abort counts as stream failure → generic SSE error copy + draft restore (if nothing streamed).
- Light color guard extended beyond tint per its stated purpose: solid white-on-brand surfaces also darken when luminance > 0.82 (safeConfig).
- `inboxfix.showAllCitations` uses {n} interpolation.
- channels-view.tsx transient parse errors during the run belonged to the parallel WAVE-E task; resolved on their side (final tsc green).

## Verification

- `bunx tsc --noEmit` — clean.
- `bun run lint` — 0 errors; remaining warnings are outside WAVE-D files (scripts/registry/layout/view-error-boundary).
