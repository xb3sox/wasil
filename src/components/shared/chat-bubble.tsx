"use client";
// Chat rows — composition over the shadcn chat primitives (ISSUE-044).
// Message/MessageAvatar/MessageContent own the row layout (align + RTL
// mirroring); Bubble owns the bubble chrome; Marker owns system notes.
// Per-message text direction is still decided by textDirection(content).
import * as React from "react";
import { cn } from "@/lib/utils";
import { fmtRelative, textDirection } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { Bot, User, StickyNote, Info, ThumbsUp, ThumbsDown, Copy } from "lucide-react";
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
 * The first three render; an interactive "+N" chip reveals the rest via
 * local state (no dialog, no layout surprise).
 * ISSUE-101 B4: chips were `<span title={...}>` — the title attribute's
 * metadata was invisible to touch + screen-reader users. Each chip is now
 * a controlled HoverCard so hover, keyboard focus and touch all reach the
 * full source details (Escape/outside-click close comes from Radix).
 */
function CitationChip({ c, index, dir }: { c: Citation; index: number; dir: "rtl" | "ltr" }) {
  const { t } = useI18n();
  // Per-chip state — sibling chips hover/focus/toggle independently.
  const [open, setOpen] = React.useState(false);
  return (
    <HoverCard open={open} onOpenChange={setOpen}>
      <HoverCardTrigger asChild>
        {/* Real button (keyboard reachable); visual footprint matches the old
            span (plus the repo's standard hover/focus-ring treatment) so chat
            rows keep their exact size (AC: no shift). */}
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-full border bg-card px-2 py-0.5 text-3xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => setOpen(false)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="text-primary">[{index + 1}]</span>
          <span className="max-w-28 truncate">{c.title}</span>
        </button>
      </HoverCardTrigger>
      {/* Portalled by Radix — popover can never shift the chat row layout. */}
      <HoverCardContent className="w-64 max-w-[calc(100vw-2rem)] p-3">
        <div dir={dir}>
          <div className="text-2xs text-muted-foreground">{t("uifix.chat.citationSource")}</div>
          <p dir="auto" className="mt-0.5 break-words text-xs font-medium">{c.title}</p>
          <div className="mt-1 text-2xs tabular-nums text-muted-foreground">
            {t("uifix.chat.citationChunk", { n: c.idx + 1 })}
            {" · "}
            {t("uifix.chat.citationRelevance", { p: Math.round(c.score * 100) })}
          </div>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}

function CitationChips({ citations, dir }: { citations: Citation[]; dir: "rtl" | "ltr" }) {
  const { t } = useI18n();
  const [showAll, setShowAll] = React.useState(false);
  const shown = showAll ? citations : citations.slice(0, 3);
  const hidden = citations.length - shown.length;
  return (
    <div className="flex flex-wrap gap-1" dir={dir}>
      {shown.map((c, i) => (
        <CitationChip key={i} c={c} index={i} dir={dir} />
      ))}
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="inline-flex items-center rounded-full border bg-card px-2 py-0.5 text-3xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          aria-label={t("inboxfix.showAllCitations", { n: hidden })}
          title={t("inboxfix.showAllCitations", { n: hidden })}
        >
          +{hidden}
        </button>
      )}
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
