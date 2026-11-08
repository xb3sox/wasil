import { cn } from "@/lib/utils";

/**
 * Wasil platform logo (public/logo.svg) as one shared component.
 *
 * Replaces the per-surface hand-rolled brand chips (Sparkles icon on a primary
 * square) that drifted from the real mark — the logo SVG is the single source
 * of truth (same asset as the favicon). Decorative by default: every surface
 * pairs it with visible brand text, so it stays out of the accessibility tree.
 */
export function BrandMark({
  size = 36,
  rounded = "rounded-xl",
  className,
}: {
  /** Rendered edge length in px (attrs + style so the SVG never stretches). */
  size?: number;
  /** Corner treatment; the SVG has its own 7.5/30 rounding that this clips to. */
  rounded?: string;
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static brand SVG; next/image adds no value for a 778-byte icon rendered at natural size
    <img
      src="/logo.svg"
      alt=""
      aria-hidden
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={cn("shrink-0 select-none", rounded, className)}
    />
  );
}
