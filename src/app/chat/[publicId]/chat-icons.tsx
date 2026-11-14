"use client";
// ── Inline icons (no extra deps; mirrored via scaleX(-1) in RTL) ────────────

import type * as React from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";

export function SendIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      <path d="m22 2-7 20-4-9-9-4Z" />
      <path d="M22 2 11 13" />
    </svg>
  );
}

export function ThumbIcon({ down, ...props }: React.SVGProps<SVGSVGElement> & { down?: boolean }) {
  // Lucide's standard thumbs — the previous hand-rolled paths were mangled
  // (mixed up/down geometry) and rendered as deformed blobs in the chat.
  return down ? <ThumbsDown {...props} /> : <ThumbsUp {...props} />;
}

export function DownloadIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m7 10 5 5 5-5" />
      <path d="M12 15V3" />
    </svg>
  );
}

export function UsersIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

export function TypingDots({ color }: { color: string }) {
  // Uses the global .typing-dot animation (globals.css) so the shared
  // prefers-reduced-motion rule disables it — animate-bounce is NOT covered.
  return (
    <span className="flex items-center gap-1 py-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="typing-dot h-2 w-2 rounded-full" style={{ backgroundColor: color, opacity: 0.55 }} />
      ))}
    </span>
  );
}
