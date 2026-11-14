"use client";
// Inbox shared helpers — filter types + tiny presentational helpers used by
// the inbox panes (Task 2-c split; state/queries stay in inbox-view.tsx).

import type { Channel, ConversationDTO, ConversationStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { FlaskConical, MessageCircle, Monitor } from "lucide-react";

export type StatusFilter = "ALL" | ConversationStatus;
export type ChannelFilter = "ALL" | "WIDGET" | "WHATSAPP";

export const STATUS_FILTERS: ConversationStatus[] = [
  "AI_HANDLING", "ESCALATED", "HUMAN_HANDLING", "WAITING", "RESOLVED",
];

export function ChannelIcon({ channel, className }: { channel: Channel; className?: string }) {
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

export function contactTitle(c: ConversationDTO, guest: string): string {
  return c.contactName || c.title || guest;
}
