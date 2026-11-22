"use client";
// Inbox shared helpers — filter types + tiny presentational helpers used by
// the inbox panes (Task 2-c split; state/queries stay in inbox-view.tsx).

import * as React from "react";
import type { Channel, ConversationDTO, ConversationStatus, LabelColor, Priority } from "@/lib/types";
import { fmtDayLabel, riyadhDayKey } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Flag, FlaskConical, Mail, MessageCircle, Monitor, Phone } from "lucide-react";

export type StatusFilter = "ALL" | ConversationStatus;
export type ChannelFilter = "ALL" | "WIDGET" | "WHATSAPP" | "EMAIL";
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

/** Channel glyph — bare icon at currentColor, shared by the tinted badge
 *  below. WAVE-D: WhatsApp keeps its own glyph (Phone); C4-a: EMAIL gets the
 *  Mail glyph — the one channel whose real-world affordance IS an envelope. */
export function ChannelGlyph({ channel, className }: { channel: Channel; className?: string }) {
  if (channel === "WHATSAPP" || channel === "WHATSAPP_SIM") {
    return <Phone className={cn("size-3.5 shrink-0", className)} aria-hidden />;
  }
  const cls = cn("size-3.5 shrink-0", className);
  if (channel === "WIDGET") return <Monitor className={cls} aria-hidden />;
  if (channel === "PLAYGROUND") return <FlaskConical className={cls} aria-hidden />;
  if (channel === "EMAIL") return <Mail className={cls} aria-hidden />;
  return <MessageCircle className={cls} aria-hidden />;
}

/** P23 — omnichannel badge: the channel glyph in a token-tinted chip. Colors
 *  come from theme tokens via color-mix() (AGENTS.md styling law — no raw
 *  palette, dark mode for free): WIDGET rides the brand teal, WHATSAPP the
 *  success green, EMAIL the gold series; PLAYGROUND and unknowns stay muted.
 *  Decorative — the channel NAME rides the adjacent sr-only/visible text the
 *  callers already render. */
export function ChannelBadge({ channel, className }: { channel: Channel; className?: string }) {
  const token =
    channel === "WIDGET"
      ? "primary"
      : channel === "WHATSAPP" || channel === "WHATSAPP_SIM"
        ? "success"
        : channel === "EMAIL"
          ? "chart-3"
          : "muted-foreground";
  const key = `var(--${token})`;
  return (
    <span
      className={cn("inline-flex size-5 shrink-0 items-center justify-center rounded-md", className)}
      style={{
        backgroundColor: `color-mix(in oklab, ${key} 12%, transparent)`,
        color: key,
      }}
      aria-hidden
    >
      <ChannelGlyph channel={channel} className="size-3" />
    </span>
  );
}

export function channelLabelKey(channel: Channel): string {
  if (channel === "WIDGET") return "inbox.channelWidget";
  if (channel === "PLAYGROUND") return "inbox.channelPlayground";
  if (channel === "EMAIL") return "inbox.channelEmail";
  return "inbox.channelWhatsapp";
}

// WAVE-D: contactPhone joins the fallback chain (before the guest label) so
// list/chat/details panes render the same title — and therefore the same
// deterministic Avatar color — for the same contact.
export function contactTitle(c: ConversationDTO, guest: string): string {
  return c.contactName || c.title || c.contactPhone || guest;
}

// ── ISSUE-127 C1 — temporal grouping (list date headings + chat day separators) ─

/** Date-group band for a conversation-list section heading. */
export type DateGroup = "today" | "yesterday" | "prev7" | "earlier";

/** i18n key per band (inbox namespace — keys live in dicts/inbox.ts). */
export const DATE_GROUP_KEYS: Record<DateGroup, string> = {
  today: "inbox.groupToday",
  yesterday: "inbox.groupYesterday",
  prev7: "inbox.groupPrev7",
  earlier: "inbox.groupEarlier",
};

/** P23 — matchMedia breakpoint hook for the inbox's three layouts (mobile
 *  stack / two resizable panes / three resizable panes). Mirrors
 *  hooks/use-mobile.ts (SSR-safe: renders the fallback until mounted, then
 *  flips — the same contract every breakpoint-driven view in the repo rides). */
export function useMinWidth(px: number): boolean {
  const [ok, setOk] = React.useState(false);
  React.useEffect(() => {
    const mql = window.matchMedia(`(min-width: ${px}px)`);
    const onChange = () => setOk(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [px]);
  return ok;
}

/** Map of the last 7 Riyadh day-keys (YYYY-MM-DD) → their date-group band.
 *  riyadhDayKey is +03:00 with no DST, so −k·24h always lands exactly k
 *  calendar days back: 0 = today, 1 = yesterday, 2–6 = the previous-7 band
 *  (the same bucket logic the analytics day-key grouping rides). Built per
 *  render (7 Intl calls) so bands stay honest across local midnight; callers
 *  memoize only per-row day-keys, which are immutable per datum. */
export function recentDayGroups(now = Date.now()): Map<string, DateGroup> {
  const m = new Map<string, DateGroup>();
  for (let k = 6; k >= 0; k--) {
    m.set(riyadhDayKey(new Date(now - k * 86_400_000)), k === 0 ? "today" : k === 1 ? "yesterday" : "prev7");
  }
  return m;
}

/** Chip label for a transcript day separator — "Today"/"Yesterday" inside the
 *  live bands, else the short Gregorian date via fmtDayLabel (day-month, Latin
 *  digits in AR per the pinned number standard — no new deps). */
export function dayChipLabel(dayKey: string, lang: string, t: (key: string) => string): string {
  const band = recentDayGroups().get(dayKey);
  if (band === "today") return t("inbox.groupToday");
  if (band === "yesterday") return t("inbox.groupYesterday");
  return fmtDayLabel(dayKey, lang);
}

/** ISSUE-127 C1 — centered hairline chip between transcript message clusters
 *  on different Riyadh calendar days (assistant-ui day-separator pattern).
 *  Presentational like its siblings: the caller owns the label. AR floor:
 *  Arabic labels render at rtl:text-xs, not the EN text-2xs; w-fit makes the
 *  symmetric mx-auto actually center the chip inside the scroller's flex-col. */
export function DaySeparator({ label }: { label: string }) {
  return (
    <div className="mx-auto my-2 w-fit rounded-full border bg-background px-2.5 py-0.5 text-2xs font-medium tabular-nums text-muted-foreground rtl:text-xs">
      {label}
    </div>
  );
}
