import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * Wasil platform logo — inlined as JSX, the single shared brand component.
 *
 * Root-cause lesson (ISSUE-051, re-applied after a sandbox rollback): the
 * preview delivery layer caches `/logo.svg` by PATH and ignores cache-busting
 * query params, so `<img src="/logo.svg">` can render stale bytes (the old Z
 * mark) to end users even when the file on disk is correct. Inlining the SVG
 * as JSX ships the mark inside the JS bundle — zero HTTP fetch, impossible to
 * cache-poison. NEVER convert this component back to <img src="/logo.svg">.
 *
 * Decorative by default: every surface pairs it with visible brand text, so
 * it stays out of the accessibility tree.
 */
export function BrandMark({
  size = 36,
  rounded = "rounded-xl",
  className,
}: {
  /** Rendered edge length in px (attrs + style so the SVG never stretches). */
  size?: number;
  /** Corner treatment; the SVG has its own 15/64 rounding that this clips to. */
  rounded?: string;
  className?: string;
}) {
  // useId keeps the gradient id unique when several marks render on one page.
  const uid = useId();
  const gid = `wasil-g-${uid.replace(/[^a-zA-Z0-9-]/g, "")}`;
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={cn("shrink-0 select-none", rounded, className)}
      role="img"
      aria-hidden
      focusable="false"
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0A7F7F" />
          <stop offset="1" stopColor="#055B5B" />
        </linearGradient>
      </defs>
      {/* Rounded teal tile (W: the chat bubble + smile = a welcoming assistant). */}
      <rect width="64" height="64" rx="15" fill={`url(#${gid})`} />
      <rect
        x="0.5"
        y="0.5"
        width="63"
        height="63"
        rx="14.5"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity="0.14"
      />
      {/* Speech bubble. */}
      <rect x="13" y="15" width="38" height="27" rx="13" fill="#FFFFFF" />
      <path fill="#FFFFFF" d="M26.5 40.5 L32 50.5 L37.5 40.5 Z" />
      {/* Friendly face: two eyes + smile. */}
      <circle cx="24.5" cy="28.5" r="3.4" fill="#076F6F" />
      <circle cx="39.5" cy="28.5" r="3.4" fill="#076F6F" />
      <path
        d="M24.5 28.5 H39.5"
        stroke="#076F6F"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
