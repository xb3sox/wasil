"use client";
// Inbox shared helpers — filter types + tiny presentational helpers used by
// the inbox panes (Task 2-c split; state/queries stay in inbox-view.tsx).

import * as React from "react";
import type { Channel, ConversationDTO, ConversationStatus, LabelColor, Priority } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Flag, FlaskConical, MessageCircle, Monitor, Phone } from "lucide-react";

export type StatusFilter = "ALL" | ConversationStatus;
export type ChannelFilter = "ALL" | "WIDGET" | "WHATSAPP";
/** ISSUE-122 — triage filters. Assignee filter: ALL | me | none | member id. */
export type PriorityFilter = "ALL" | Priority;
export type AssigneeFilter = "ALL" | "me" | "none" | (string & {});

export const STATUS_FILTERS: ConversationStatus[] = [
  "AI_HANDLING", "ESCALATED", "HUMAN_HANDLING", "WAITING", "RESOLVED",
];

/** Token-key → chip text/tint style. Colors come from theme tokens via
 *  color-mix() (AGENTS.md styling law) — dark mode + contrast for free, and
 *  an unknown key degrades to primary before it can paint an empty var(). */
export function labelStyle(color: LabelColor): React.CSSProperties {
  const key = `var(--${color}, var(--primary))`;
  return {
    backgroundColor: `color-mix(in oklab, ${key} 14%, transparent)`,
    color: key,
  };
}

/** Solid dot variant (list rows) — the dot is decorative; names stay in the
 *  sr-only text emitted by the caller. */
export function labelDotStyle(color: LabelColor): React.CSSProperties {
  return { backgroundColor: `var(--${color}, var(--primary))` };
}

/** Priority flag glyph — URGENT (destructive) and HIGH (warning) render,
 *  NORMAL/LOW render nothing (they are the absence of a triage signal, not a
 *  badge to compete with the status dot). */
export function PriorityFlag({ priority, label }: { priority: Priority | undefined; label: string }) {
  if (priority !== "URGENT" && priority !== "HIGH") return null;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center",
        priority === "URGENT" ? "text-destructive" : "text-warning",
      )}
      title={label}
    >
      {/* sr-only text carries the state (dot-only pattern, WAVE-D) */}
      <span className="sr-only">{label}</span>
      <Flag className="size-3.5" aria-hidden />
    </span>
  );
}

/** Label dots for dense rows — max 3 shown, "+n" overflow, sr-only names. */
export function LabelDots({ labels, a11y }: { labels: ConversationDTO["labels"]; a11y: string }) {
  if (!labels || labels.length === 0) return null;
  const shown = labels.slice(0, 3);
  const rest = labels.length - shown.length;
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5">
      <span className="sr-only">{a11y}</span>
      {shown.map((l) => (
        <span
          key={l.id}
          className="size-1.5 rounded-full"
          style={labelDotStyle(l.color)}
          aria-hidden
        />
      ))}
      {rest > 0 ? (
        <span className="text-2xs leading-none tabular-nums text-muted-foreground" aria-hidden>
          +{rest}
        </span>
      ) : null}
    </span>
  );
}

export function ChannelIcon({ channel, className }: { channel: Channel; className?: string }) {
  // WAVE-D: WhatsApp channels get their own glyph (Phone) + tint instead of
  // blending into the generic MessageCircle fallback.
  if (channel === "WHATSAPP" || channel === "WHATSAPP_SIM") {
    return <Phone className={cn("size-3.5 shrink-0 text-success", className)} aria-hidden />;
  }
  const cls = cn("size-3.5 shrink-0 text-muted-foreground", className);
  if (channel === "WIDGET") return <Monitor className={cls} aria-hidden />;
  if (channel === "PLAYGROUND") return <FlaskConical className={cls} aria-hidden />;
  return <MessageCircle className={cls} aria-hidden />;
}

export function channelLabelKey(channel: Channel): string {
  if (channel === "WIDGET") return "inbox.channelWidget";
  if (channel === "PLAYGROUND") return "inbox.channelPlayground";
  return "inbox.channelWhatsapp";
}

// WAVE-D: contactPhone joins the fallback chain (before the guest label) so
// list/chat/details panes render the same title — and therefore the same
// deterministic Avatar color — for the same contact.
export function contactTitle(c: ConversationDTO, guest: string): string {
  return c.contactName || c.title || c.contactPhone || guest;
}
