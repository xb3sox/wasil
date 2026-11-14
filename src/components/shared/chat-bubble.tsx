"use client";
// Chat rows — composition over the shadcn chat primitives (ISSUE-044).
// Message/MessageAvatar/MessageContent own the row layout (align + RTL
// mirroring); Bubble owns the bubble chrome; Marker owns system notes.
// Per-message text direction is still decided by textDirection(content).
import { cn } from "@/lib/utils";
import { textDirection } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { Bot, User, StickyNote, Info, ThumbsUp, ThumbsDown } from "lucide-react";
import type { Citation, SenderType } from "@/lib/types";
import { Message, MessageAvatar, MessageContent } from "@/components/ui/message";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Marker, MarkerIcon, MarkerContent } from "@/components/ui/marker";
import { Markdown } from "@/components/shared/markdown";

function MessageAvatarIcon({ kind }: { kind: "bot" | "user" }) {
  return kind === "bot" ? <Bot className="size-4" /> : <User className="size-4" />;
}

export function ChatBubble({
  senderType,
  content,
  citations,
  simulate,
  rating,
  ratingNote,
}: {
  senderType: SenderType;
  content: string;
  citations?: Citation[];
  simulate?: boolean;
  /** Persisted visitor CSAT mark (AI replies only) — read-only in the dashboard. */
  rating?: "UP" | "DOWN" | null;
  /** Comment the visitor attached to the rating. */
  ratingNote?: string | null;
}) {
  const { t } = useI18n();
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
    <Message
      align={isVisitor ? "start" : "end"}
      dir={dir}
      className={isVisitor ? "justify-start" : "justify-end"}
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
        {citations && citations.length > 0 && (
          <div className="flex flex-wrap gap-1" dir={dir}>
            {citations.slice(0, 3).map((c, i) => (
              <span key={i} className="inline-flex items-center gap-1 rounded-full border bg-card px-2 py-0.5 text-3xs text-muted-foreground" title={c.title}>
                <span className="text-primary">[{i + 1}]</span>
                <span className="max-w-28 truncate">{c.title}</span>
              </span>
            ))}
          </div>
        )}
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
      </MessageContent>
    </Message>
  );
}

export function TypingDots({ label }: { label?: string }) {
  return (
    <Message align="end" dir="auto" className="w-fit justify-end" aria-live="polite">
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
