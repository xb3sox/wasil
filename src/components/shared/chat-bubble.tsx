"use client";
import { cn } from "@/lib/utils";
import { textDirection } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { Bot, User, StickyNote, Info, ThumbsUp, ThumbsDown } from "lucide-react";
import type { Citation, SenderType } from "@/lib/types";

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
    return (
      <div className="flex justify-center py-1" dir={dir}>
        <span className="inline-flex max-w-[90%] items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-center text-xs text-muted-foreground">
          <Info className="size-3 shrink-0" />
          <span className="whitespace-pre-wrap">{content}</span>
        </span>
      </div>
    );
  }

  if (isNote) {
    return (
      <div className="flex justify-start" dir={dir}>
        <div className="max-w-[85%] rounded-lg border border-warning/40 bg-warning/10 px-3 py-2">
          <div className="mb-0.5 flex items-center gap-1 text-[11px] font-semibold text-warning">
            <StickyNote className="size-3" />
            {t("common.internalNote")}
          </div>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{content}</p>
        </div>
      </div>
    );
  }

  return (
    <div className={cn("flex w-full gap-2", isVisitor ? "justify-start" : "justify-end")}>
      {!isVisitor && (
        <span className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary" aria-hidden>
          <Bot className="size-4" />
        </span>
      )}
      <div className={cn("max-w-[85%] min-w-0", isVisitor ? "items-start" : "items-end")}>
        <div
          className={cn(
            "rounded-2xl px-3.5 py-2 text-sm leading-relaxed",
            isVisitor ? "rounded-es-sm bg-muted text-foreground" : "rounded-ee-sm bg-primary text-primary-foreground",
          )}
          dir={dir}
          style={isVisitor ? undefined : { textAlign: "start" }}
        >
          <p className="whitespace-pre-wrap break-words">{content}</p>
        </div>
        {citations && citations.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1" dir={dir}>
            {citations.slice(0, 3).map((c, i) => (
              <span key={i} className="inline-flex items-center gap-1 rounded-full border bg-card px-2 py-0.5 text-[10px] text-muted-foreground" title={c.title}>
                <span className="text-primary">[{i + 1}]</span>
                <span className="max-w-28 truncate">{c.title}</span>
              </span>
            ))}
          </div>
        )}
        {simulate && (
          <span className="mt-0.5 block text-[10px] text-muted-foreground" dir={dir}>
            {t("inbox.simulatedTag")}
          </span>
        )}
        {/* Visitor CSAT — read-only badge so staff sees feedback without an
            editor (the widget owns rating; the dashboard only mirrors it). */}
        {senderType === "AI" && (rating || ratingNote) && (
          <div className="mt-1 flex flex-wrap items-center gap-1.5" dir="auto">
            {rating && (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium",
                  rating === "UP" ? "border-success/40 bg-success/10 text-success" : "border-destructive/40 bg-destructive/10 text-destructive",
                )}
              >
                {rating === "UP" ? <ThumbsUp className="size-3" aria-hidden /> : <ThumbsDown className="size-3" aria-hidden />}
                <span>{rating === "UP" ? t("csat.up") : t("csat.down")}</span>
              </span>
            )}
            {ratingNote && (
              <span
                className="inline-flex max-w-56 items-center gap-1 rounded-full border bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground"
                title={t("csat.note")}
              >
                <StickyNote className="size-3 shrink-0" aria-hidden />
                <span className="truncate">{ratingNote}</span>
              </span>
            )}
          </div>
        )}
      </div>
      {isVisitor && (
        <span className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground" aria-hidden>
          <User className="size-4" />
        </span>
      )}
    </div>
  );
}

export function TypingDots({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-1.5 text-muted-foreground" aria-live="polite">
      <span className="flex size-7 items-center justify-center rounded-full bg-primary/10 text-primary" aria-hidden>
        <Bot className="size-4" />
      </span>
      <span className="inline-flex items-center gap-1 rounded-2xl bg-muted px-3 py-2.5">
        <span className="typing-dot size-1.5 rounded-full bg-current" />
        <span className="typing-dot size-1.5 rounded-full bg-current" />
        <span className="typing-dot size-1.5 rounded-full bg-current" />
        {label ? <span className="ms-1 text-xs">{label}</span> : null}
      </span>
    </div>
  );
}
