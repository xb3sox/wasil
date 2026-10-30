"use client";
import * as React from "react";
import { cn } from "@/lib/utils";
import { textDirection } from "@/lib/format";
import { Bot, User, StickyNote, Info } from "lucide-react";
import type { Citation, SenderType } from "@/lib/types";

export function ChatBubble({
  senderType,
  content,
  createdAt,
  citations,
  simulate,
  compact,
}: {
  senderType: SenderType;
  content: string;
  createdAt?: string;
  citations?: Citation[];
  simulate?: boolean;
  compact?: boolean;
}) {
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
          <div className="mb-0.5 flex items-center gap-1 text-[11px] font-semibold text-warning-foreground">
            <StickyNote className="size-3" />
            ملاحظة داخلية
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
            isVisitor ? "rounded-bs-sm bg-muted text-foreground" : "rounded-be-sm bg-primary text-primary-foreground",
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
            محاكاة واتساب
          </span>
        )}
        {createdAt && !compact ? null : null}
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
