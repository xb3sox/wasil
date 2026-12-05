"use client";

import { useState } from "react";

import { cn } from "@workspace/ui";
import { Bubble, BubbleContent } from "@workspace/ui-web/bubble";

import { splitBidiIsolates } from "~/modules/common/markdown/bidi";
import { SafeMarkdown } from "~/modules/common/markdown/safe-markdown";

import type { UIMessage } from "ai";
import type { ComponentProps } from "react";

type BubbleVariant = ComponentProps<typeof Bubble>["variant"];

/**
 * One chat bubble for the playground, inbox and hosted chat. Direction is
 * resolved from the text (`dir="auto"`), so a reply in Arabic reads right to
 * left in /en and an English one left to right in /ar. Tails and alignment
 * use logical sides and mirror with the page.
 */
export function ChatMessage({
  text,
  align = "start",
  variant = "default",
  markdown = false,
  streaming = false,
  compact = false,
  className,
}: {
  text: string;
  align?: "start" | "end";
  variant?: BubbleVariant;
  /** Model replies are markdown; anything a person typed is shown as typed. */
  markdown?: boolean;
  /** Live model output: hide half-typed markdown syntax. */
  streaming?: boolean;
  /** Smaller text, for dense lists such as the inbox thread. */
  compact?: boolean;
  className?: string;
}) {
  const textClassName = compact ? "text-sm" : undefined;
  return (
    <Bubble align={align} variant={variant}>
      <BubbleContent
        dir="auto"
        className={cn("[&:dir(rtl)]:leading-[1.75]", className)}
      >
        {markdown ? (
          <SafeMarkdown streaming={streaming} className={textClassName}>
            {text}
          </SafeMarkdown>
        ) : (
          <p className={cn("whitespace-pre-wrap", textClassName)}>
            <BidiText text={text} />
          </p>
        )}
      </BubbleContent>
    </Bubble>
  );
}

/** Plain text with URLs, emails, phone numbers and order IDs in <bdi>. */
export function BidiText({ text }: { text: string }) {
  return splitBidiIsolates(text).map(({ text: part, isolate }, index) =>
    // Segments never move, so the index is a stable key.
    isolate ? <bdi key={index}>{part}</bdi> : part,
  );
}

/**
 * Screen readers hear a streamed reply once, when it is complete, instead
 * of every token. The message list itself must not be a live region.
 */
export function ChatReplyAnnouncer({
  text,
  isStreaming,
}: {
  /** The latest assistant reply. */
  text: string;
  isStreaming: boolean;
}) {
  const [wasStreaming, setWasStreaming] = useState(isStreaming);
  const [announcement, setAnnouncement] = useState("");

  if (wasStreaming !== isStreaming) {
    setWasStreaming(isStreaming);
    if (!isStreaming) setAnnouncement(toSpokenText(text));
  }

  return (
    <p className="sr-only" aria-live="polite" aria-atomic="true">
      {announcement}
    </p>
  );
}

/** Text of the last assistant message, for {@link ChatReplyAnnouncer}. */
export function lastReplyText(messages: UIMessage[]): string {
  const reply = messages.findLast((message) => message.role === "assistant");
  return (reply?.parts ?? [])
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("");
}

/** Drops markdown markers a screen reader would read out loud. */
function toSpokenText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[*_`#>~|]+/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}
