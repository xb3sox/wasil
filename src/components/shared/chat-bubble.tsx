"use client";
// Chat rows — composition over the shadcn chat primitives (ISSUE-044).
// Message/MessageAvatar/MessageContent own the row layout (align + RTL
// mirroring); Bubble owns the bubble chrome; Marker owns system notes.
// Per-message text direction is still decided by textDirection(content).
import * as React from "react";
import { cn } from "@/lib/utils";
import { fmtRelative, textDirection } from "@/lib/format";
import { sanitizeUrl, displayHostname } from "@/lib/sanitize";
import { useI18n } from "@/lib/i18n";
import { Bot, User, StickyNote, Info, ThumbsUp, ThumbsDown, Copy, BookOpen, ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import type { Citation, SenderType } from "@/lib/types";
import { Message, MessageAvatar, MessageContent } from "@/components/ui/message";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Marker, MarkerIcon, MarkerContent } from "@/components/ui/marker";
import { Button } from "@/components/ui/button";
import { HoverCard, HoverCardTrigger, HoverCardContent } from "@/components/ui/hover-card";
import { Markdown } from "@/components/shared/markdown";

function MessageAvatarIcon({ kind }: { kind: "bot" | "user" }) {
  return kind === "bot" ? <Bot className="size-4" /> : <User className="size-4" />;
}

/**
 * Citation chips — WAVE-D audit: >3 citations used to be sliced silently.
 * The first three render inline; the rest live behind the "+N" chip (no
 * dialog, no layout surprise).
 * ISSUE-101 B4: chips were `<span title={...}>` — the title attribute's
 * metadata was invisible to touch + screen-reader users. Each chip is now
 * a controlled HoverCard so hover, keyboard focus and touch all reach the
 * full source details (Escape/outside-click close comes from Radix).
 * ISSUE-127 C1 (2026-11-22): re-authored from Vercel AI Elements'
 * Sources/InlineCitation per the adoption ruling — surgical extension, not
 * a parallel component. The chip grammar STAYS the trigger (bordered
 * rounded-full, BookOpen, [n] index); the card gains a hostname badge +
 * optional quote when the data carries them, and the "+N" reveal becomes
 * an in-card n/m stepper (plain index state — their embla carousel was
 * dropped). Their unguarded `new URL(sources[0]).hostname` crash is fixed
 * by routing every href through sanitizeUrl and every hostname through
 * displayHostname (src/lib/sanitize.ts — try/catch'd, never throws).
 */

/** ISSUE-127 C1 (2026-11-22): the shipped Citation carries no url/snippet
 *  (server citationsOf maps sourceId/title/idx/score only), but the
 *  playground casts SSE meta loosely — narrow the optional extras at render
 *  time so the card lights up the moment the engine starts sending them,
 *  and never renders an unsanitized href before that. */
type CitationExtras = { url?: unknown; snippet?: unknown };

/** Sanitized href + display hostname for a citation — both "" when it
 *  carries no usable link (sanitizeUrl collapses every non-http(s)/mailto
 *  scheme to "#", treated as no-link rather than a dead hash anchor). */
function citationHref(c: Citation): { href: string; host: string } {
  const raw = (c as CitationExtras).url;
  if (typeof raw !== "string" || raw === "") return { href: "", host: "" };
  const href = sanitizeUrl(raw);
  if (href === "#") return { href: "", host: "" };
  // mailto: and other hostless-but-safe URLs keep the link, drop the badge
  // (displayHostname returns "" for them — it never throws on junk).
  return { href, host: displayHostname(href) };
}

/** Optional quote snippet, trimmed + capped (render-DoS guard, the same
 *  philosophy as truncateMessage in src/lib/sanitize.ts). */
function citationSnippet(c: Citation): string | undefined {
  const raw = (c as CitationExtras).snippet;
  if (typeof raw !== "string") return undefined;
  const s = raw.trim();
  return s ? s.slice(0, 240) : undefined;
}

/**
 * ISSUE-127 C1 (2026-11-22): citation cards now carry interactive content
 * (source link, stepper) — the old instant mouseleave/blur would snap them
 * shut mid-travel and mid-click. Same grammar as SourceTitleCell
 * (source-table.tsx): a 150ms pointer grace lets the cursor cross the
 * portalled sideOffset gap, plus portal-aware focus containment — blur only
 * closes once focus settles outside trigger AND card, and the hop INTO the
 * card preventDefaults Radix's composed trigger-blur close (Radix's
 * composeEventHandlers honors defaultPrevented).
 */
function useCitationCard() {
  // Per-chip state — sibling chips hover/focus/toggle independently.
  const [open, setOpen] = React.useState(false);
  const closeTimer = React.useRef<number | null>(null);
  const cardRef = React.useRef<HTMLDivElement | null>(null);
  const cancelClose = React.useCallback(() => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);
  React.useEffect(() => cancelClose, [cancelClose]);
  const openCard = React.useCallback(() => {
    cancelClose();
    setOpen(true);
  }, [cancelClose]);
  const queueClose = React.useCallback(() => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      // Mirror Radix's hasSelectionRef guard: selecting the quote must not
      // snap the card shut when the pointer leaves mid-selection (Escape /
      // outside-click dismissal still works).
      const sel = window.getSelection();
      const anchor = sel?.anchorNode;
      if (sel && !sel.isCollapsed && anchor && cardRef.current?.contains(anchor)) return;
      setOpen(false);
    }, 150);
  }, [cancelClose]);
  /** Chip-side blur: a hop into the portalled card is swallowed (the card
   *  must stay under the new focus target); anything else queues the grace
   *  close. */
  const onTriggerBlur = React.useCallback(
    (e: React.FocusEvent<HTMLButtonElement>) => {
      if (e.relatedTarget instanceof Node && cardRef.current?.contains(e.relatedTarget)) {
        e.preventDefault(); // blocks Radix's composed trigger-blur close
        return;
      }
      queueClose();
    },
    [queueClose],
  );
  /** Radix-side state changes: opens are idempotent; closes (Escape /
   *  outside-click / Radix's own delayed hover close) apply immediately —
   *  the 150ms grace timer normally wins the hover paths first. */
  const onOpenChange = React.useCallback(
    (next: boolean) => {
      if (next) {
        openCard();
      } else {
        cancelClose();
        setOpen(false);
      }
    },
    [openCard, cancelClose],
  );
  return { open, setOpen, cardRef, openCard, queueClose, cancelClose, onTriggerBlur, onOpenChange };
}

/**
 * ISSUE-127 C1 (2026-11-22): shared card body, re-authored from AI
 * Elements' InlineCitationSource/Quote — [n] + title (the link only when a
 * sanitized URL exists), hostname badge, optional quote, chunk/relevance
 * meta. Their physical border-l/pl became logical border-s/ps; AR wordy
 * copy sits at text-xs (design law), the hostname badge is a pure Latin
 * run so it keeps text-2xs.
 */
function CitationSourceDetails({ c, index, href, host }: { c: Citation; index: number; href: string; host: string }) {
  const { t } = useI18n();
  const snippet = citationSnippet(c);
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 truncate text-xs text-muted-foreground">{t("uifix.chat.citationSource")}</div>
        {host ? (
          <span dir="ltr" className="max-w-40 shrink-0 truncate rounded-md bg-secondary px-1.5 py-0.5 text-2xs text-secondary-foreground">
            {host}
          </span>
        ) : null}
      </div>
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          dir="auto"
          className="mt-0.5 block break-words rounded-sm text-xs font-medium underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <span className="text-primary tabular-nums">[{index + 1}]</span> {c.title}
          <ExternalLink className="ms-1 inline size-3 align-text-bottom text-muted-foreground" aria-hidden />
        </a>
      ) : (
        <p dir="auto" className="mt-0.5 break-words text-xs font-medium">
          <span className="text-primary tabular-nums">[{index + 1}]</span> {c.title}
        </p>
      )}
      {snippet ? (
        <blockquote
          dir="auto"
          className="mt-2 line-clamp-3 border-s-2 border-muted ps-2 text-xs italic leading-relaxed text-muted-foreground"
        >
          {snippet}
        </blockquote>
      ) : null}
      <div className="mt-2 text-xs tabular-nums text-muted-foreground">
        {t("uifix.chat.citationChunk", { n: c.idx + 1 })}
        {" · "}
        {t("uifix.chat.citationRelevance", { p: Math.round(c.score * 100) })}
      </div>
    </>
  );
}

function CitationChip({ c, index, dir }: { c: Citation; index: number; dir: "rtl" | "ltr" }) {
  // Destructured (not card.*) — the react-hooks/refs rule taints any object
  // that carries a ref, so the hook's members must bind to plain locals.
  const { open, setOpen, cardRef, openCard, queueClose, cancelClose, onTriggerBlur, onOpenChange } = useCitationCard();
  const { href, host } = citationHref(c);
  return (
    <HoverCard open={open} onOpenChange={onOpenChange}>
      <HoverCardTrigger asChild>
        {/* Real button (keyboard reachable); visual footprint matches the old
            span (plus the repo's standard hover/focus-ring treatment) so chat
            rows keep their exact size (AC: no shift). ISSUE-127 C1: BookOpen
            marks the chip as a source affordance (AI Elements' Source uses
            the same glyph). */}
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-full border bg-card px-2 py-0.5 text-3xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          onMouseEnter={openCard}
          onMouseLeave={queueClose}
          onFocus={openCard}
          onBlur={onTriggerBlur}
          onClick={() => setOpen((v) => !v)}
        >
          <BookOpen className="size-3 shrink-0" aria-hidden />
          <span className="text-primary tabular-nums">[{index + 1}]</span>
          <span className="max-w-28 truncate">{c.title}</span>
        </button>
      </HoverCardTrigger>
      {/* Portalled by Radix — popover can never shift the chat row layout.
          The inner div owns the focus-containment ref (useCitationCard). */}
      <HoverCardContent
        className="w-64 max-w-[calc(100vw-2rem)] p-3"
        onMouseEnter={cancelClose}
        onMouseLeave={queueClose}
      >
        <div ref={cardRef} dir={dir}>
          <CitationSourceDetails c={c} index={index} href={href} host={host} />
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}

/**
 * ISSUE-127 C1 (2026-11-22): the old "+N" chip expanded the remaining chips
 * into the row (showAll state). Per the adoption ruling it now opens ONE
 * card with a plain-index n/m stepper (AI Elements' embla carousel was
 * dropped). Radix keeps HoverCard content out of the tab order, so the
 * trigger also steps on Left/Right — mirrored in RTL — while the stepper
 * buttons stay the pointer affordance with localized aria-labels.
 */
function MoreSourcesChip({ sources, startIndex, dir }: { sources: Citation[]; startIndex: number; dir: "rtl" | "ltr" }) {
  const { t } = useI18n();
  // Destructured — see CitationChip (react-hooks/refs taints card.* objects).
  const { open, setOpen, cardRef, openCard, queueClose, cancelClose, onTriggerBlur, onOpenChange } = useCitationCard();
  const [i, setI] = React.useState(0);
  // Defensive clamp — sources identity can change across renders.
  const clamp = (v: number) => Math.min(sources.length - 1, Math.max(0, v));
  const idx = clamp(i);
  const c = sources[idx];
  if (!c) return null;
  const { href, host } = citationHref(c);
  const step = (delta: number) => setI((v) => clamp(clamp(v) + delta));
  const forwardKey = dir === "rtl" ? "ArrowLeft" : "ArrowRight";
  const backKey = dir === "rtl" ? "ArrowRight" : "ArrowLeft";
  return (
    <HoverCard open={open} onOpenChange={onOpenChange}>
      <HoverCardTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-full border bg-card px-2 py-0.5 text-3xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          aria-label={t("uifix.chat.citationMore", { n: sources.length })}
          title={t("uifix.chat.citationMore", { n: sources.length })}
          onMouseEnter={openCard}
          onMouseLeave={queueClose}
          onFocus={openCard}
          onBlur={onTriggerBlur}
          onClick={() => setOpen((v) => !v)}
          onKeyDown={(e) => {
            if (e.key === forwardKey) {
              e.preventDefault();
              step(1);
            } else if (e.key === backKey) {
              e.preventDefault();
              step(-1);
            }
          }}
        >
          <BookOpen className="size-3 shrink-0" aria-hidden />
          <span className="text-primary tabular-nums">+{sources.length}</span>
        </button>
      </HoverCardTrigger>
      <HoverCardContent
        className="w-64 max-w-[calc(100vw-2rem)] p-3"
        onMouseEnter={cancelClose}
        onMouseLeave={queueClose}
      >
        <div ref={cardRef} dir={dir}>
          <CitationSourceDetails c={c} index={startIndex + idx} href={href} host={host} />
          {/* n/m stepper — rounded-lg row (radius tiers). The visible counter
              is a dir=ltr tabular Latin run; the localized wordy form rides
              sr-only inside the polite status region (announced on step). */}
          <div className="mt-2 flex items-center justify-between gap-1 rounded-lg bg-muted/50 p-1">
            <button
              type="button"
              aria-label={t("uifix.chat.citationPrev")}
              disabled={idx === 0}
              onClick={() => step(-1)}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
            >
              <ChevronLeft className="size-3.5 rtl:rotate-180" aria-hidden />
            </button>
            <span role="status" className="min-w-12 text-center">
              <span className="sr-only">{t("uifix.chat.citationOf", { n: idx + 1, m: sources.length })}</span>
              <span aria-hidden="true" dir="ltr" className="text-2xs tabular-nums text-muted-foreground">
                {idx + 1} / {sources.length}
              </span>
            </span>
            <button
              type="button"
              aria-label={t("uifix.chat.citationNext")}
              disabled={idx === sources.length - 1}
              onClick={() => step(1)}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
            >
              <ChevronRight className="size-3.5 rtl:rotate-180" aria-hidden />
            </button>
          </div>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}

function CitationChips({ citations, dir }: { citations: Citation[]; dir: "rtl" | "ltr" }) {
  // WAVE-D cap kept: first three chips render inline; the rest live behind
  // the +N stepper card (ISSUE-127 C1) — no row expansion, no layout surprise.
  const shown = citations.slice(0, 3);
  const hidden = citations.slice(3);
  return (
    <div className="flex flex-wrap gap-1" dir={dir}>
      {shown.map((c, i) => (
        <CitationChip key={`${i}-${c.sourceId}-${c.idx}`} c={c} index={i} dir={dir} />
      ))}
      {hidden.length > 0 && <MoreSourcesChip sources={hidden} startIndex={3} dir={dir} />}
    </div>
  );
}

export function ChatBubble({
  senderType,
  content,
  citations,
  simulate,
  rating,
  ratingNote,
  createdAt,
  onCopy,
}: {
  senderType: SenderType;
  content: string;
  citations?: Citation[];
  simulate?: boolean;
  /** Persisted visitor CSAT mark (AI replies only) — read-only in the dashboard. */
  rating?: "UP" | "DOWN" | null;
  /** Comment the visitor attached to the rating. */
  ratingNote?: string | null;
  /** WAVE-D (backward-compatible addition): renders a muted micro footer
   *  (tabular-nums relative time) under the bubble when provided. */
  createdAt?: string | Date;
  /** WAVE-D (backward-compatible addition): enables the hover-revealed copy
   *  affordance in the footer; the caller owns clipboard + toast feedback. */
  onCopy?: () => void;
}) {
  const { t, lang } = useI18n();
  const isVisitor = senderType === "VISITOR";
  const isNote = senderType === "NOTE";
  const isSystem = senderType === "SYSTEM";
  const dir = textDirection(content);

  if (isSystem) {
    // System notes → Marker (kit-owned divider row).
    return (
      <Marker className="justify-center py-1" dir={dir}>
        <MarkerIcon className="size-3"><Info className="size-3" /></MarkerIcon>
        <MarkerContent className="rounded-full bg-muted px-3 py-1 text-center text-xs">
          {content}
        </MarkerContent>
      </Marker>
    );
  }

  if (isNote) {
    // Internal staff notes — outline bubble tinted warning; not a chat
    // participant row (no avatar/align), same as before.
    return (
      <div className="flex justify-start" dir={dir}>
        <Bubble
          variant="outline"
          align="start"
          className="max-w-[85%] *:data-[slot=bubble-content]:border-warning/30 *:data-[slot=bubble-content]:bg-warning/10"
        >
          <BubbleContent className="rounded-xl px-3 py-2">
            <div className="mb-0.5 flex items-center gap-1 text-2xs font-semibold text-warning">
              <StickyNote className="size-3" />
              {t("common.internalNote")}
            </div>
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{content}</p>
          </BubbleContent>
        </Bubble>
      </div>
    );
  }

  return (
    /* The Message primitive already carries the named group (group/message) —
       the footer's hover reveal targets it (WAVE-D per-message affordances).
       justify-start in BOTH branches: align="end" flips the row with
       flex-row-reverse, which also flips main-start to the inline END — so
       justify-start is what packs the end row flush against its edge.
       (justify-end packed the content's max-w-[85%] slack at the end edge,
       insetting staff rows ~15%−36px off the edge in either direction.) */
    <Message
      align={isVisitor ? "start" : "end"}
      dir={dir}
      className="justify-start"
    >
      <MessageAvatar
        aria-hidden
        className={cn(
          "mt-1 size-7 shrink-0 min-w-0 self-start",
          isVisitor ? "bg-secondary text-secondary-foreground" : "bg-primary/10 text-primary",
        )}
      >
        <MessageAvatarIcon kind={isVisitor ? "user" : "bot"} />
      </MessageAvatar>
      <MessageContent className="max-w-[85%] gap-1">
        <Bubble
          variant={isVisitor ? "muted" : "default"}
          className="text-sm"
          style={isVisitor ? undefined : { textAlign: "start" }}
        >
          <BubbleContent className="rounded-2xl px-3.5 py-2 leading-relaxed">
            {/* AI copy is markdown-authored — rendered (GFM), never shown raw.
                Visitor + note text stays literal (whitespace-pre-wrap). The filled
                assistant bubble renders the onDark code/link tints. */}
            {isVisitor ? (
              <p className="whitespace-pre-wrap break-words">{content}</p>
            ) : (
              <Markdown content={content} onDark />
            )}
          </BubbleContent>
        </Bubble>
        {citations && citations.length > 0 && <CitationChips citations={citations} dir={dir} />}
        {simulate && (
          <span className="block text-3xs text-muted-foreground" dir={dir}>
            {t("inbox.simulatedTag")}
          </span>
        )}
        {/* Visitor CSAT — read-only badge so staff sees feedback without an
            editor (the widget owns rating; the dashboard only mirrors it). */}
        {senderType === "AI" && (rating || ratingNote) && (
          <div className="flex flex-wrap items-center gap-1.5" dir="auto">
            {rating && (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-3xs font-medium",
                  rating === "UP" ? "border-success/30 bg-success/10 text-success" : "border-destructive/30 bg-destructive/10 text-destructive",
                )}
              >
                {rating === "UP" ? <ThumbsUp className="size-3" aria-hidden /> : <ThumbsDown className="size-3" aria-hidden />}
                <span>{rating === "UP" ? t("csat.up") : t("csat.down")}</span>
              </span>
            )}
            {ratingNote && (
              <span
                className="inline-flex max-w-56 items-center gap-1 rounded-full border bg-card px-1.5 py-0.5 text-3xs text-muted-foreground"
                title={t("csat.note")}
              >
                <StickyNote className="size-3 shrink-0" aria-hidden />
                <span className="truncate">{ratingNote}</span>
              </span>
            )}
          </div>
        )}
        {/* WAVE-D per-message footer — relative time + optional hover-revealed
            copy affordance. Deliberately NOT data-slot="message-footer": the
            kit couples that slot to a bottom-aligned avatar (translate hack)
            which conflicts with this row's self-start avatar. */}
        {(createdAt || onCopy) && (
          <div
            data-slot="chat-bubble-footer"
            className={cn(
              "flex w-fit items-center gap-1.5 text-3xs tabular-nums text-muted-foreground",
              !isVisitor && "self-end",
            )}
            dir={dir}
          >
            {createdAt ? <span>{fmtRelative(createdAt, lang)}</span> : null}
            {onCopy ? (
              <Button
                variant="ghost"
                size="icon"
                className={cn(
                  // Touch target (final-audit fix): 44px on mobile (it is
                  // always visible on touch via the hover:none rule below),
                  // compact again from sm: up — ghost icon buttons are
                  // visually just the glyph, so only the hit box grows.
                  "size-11 text-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:size-7",
                  // Hover-gated reveal; keyboard focus and touch (no hover)
                  // surfaces keep it visible and operable.
                  "opacity-0 transition-opacity group-hover/message:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100",
                )}
                onClick={onCopy}
                aria-label={t("chat.copyMessage")}
                title={t("chat.copyMessage")}
              >
                <Copy className="size-3.5" aria-hidden />
              </Button>
            ) : null}
          </div>
        )}
      </MessageContent>
    </Message>
  );
}

export function TypingDots({ label }: { label?: string }) {
  return (
    /* self-end (not justify-end): the w-fit row sits in the scroller's
       flex-col, so aligning ITSELF to the inline end is what lands the
       indicator on the AI side — justify-end is a no-op on a content-sized
       row and left the dots on the visitor side in both directions. */
    <Message align="end" dir="auto" className="w-fit self-end" aria-live="polite">
      <MessageAvatar
        aria-hidden
        className="mt-1 size-7 shrink-0 min-w-0 self-start bg-primary/10 text-primary"
      >
        <Bot className="size-4" />
      </MessageAvatar>
      <Bubble variant="muted" className="text-muted-foreground">
        <BubbleContent className="flex items-center gap-1.5 rounded-2xl px-3 py-2.5">
          <span className="typing-dot size-1.5 rounded-full bg-current" />
          <span className="typing-dot size-1.5 rounded-full bg-current" />
          <span className="typing-dot size-1.5 rounded-full bg-current" />
          {label ? <span className="ms-1 text-xs">{label}</span> : null}
        </BubbleContent>
      </Bubble>
    </Message>
  );
}
