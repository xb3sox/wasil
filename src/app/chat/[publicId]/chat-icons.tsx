"use client";
// ── Inline icons ──────────────────────────────────────────────────────────────
// WAVE-D: Send/Download/Users are lucide-react imports now — the three
// hand-copied SVGs were drift-prone duplicates of the same glyphs. Prop
// signatures stay (className) so call sites are untouched. Mirroring in RTL
// keeps using the existing .flip-rtl utility.

import type * as React from "react";
import { Download, Send, ThumbsDown, ThumbsUp, Users } from "lucide-react";

export function SendIcon(props: React.SVGProps<SVGSVGElement>) {
  // aria-hidden stays baked-in first so callers can still override it.
  return <Send aria-hidden {...props} />;
}

export function ThumbIcon({ down, ...props }: React.SVGProps<SVGSVGElement> & { down?: boolean }) {
  // Lucide's standard thumbs — the previous hand-rolled paths were mangled
  // (mixed up/down geometry) and rendered as deformed blobs in the chat.
  return down ? <ThumbsDown {...props} /> : <ThumbsUp {...props} />;
}

export function DownloadIcon(props: React.SVGProps<SVGSVGElement>) {
  return <Download aria-hidden {...props} />;
}

export function UsersIcon(props: React.SVGProps<SVGSVGElement>) {
  return <Users aria-hidden {...props} />;
}

export function TypingDots({ color }: { color: string }) {
  // Uses the global .typing-dot animation (globals.css) so the shared
  // prefers-reduced-motion rules disable it — animate-bounce is NOT covered.
  return (
    <span className="flex items-center gap-1 py-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="typing-dot h-2 w-2 rounded-full" style={{ backgroundColor: color, opacity: 0.55 }} />
      ))}
    </span>
  );
}
