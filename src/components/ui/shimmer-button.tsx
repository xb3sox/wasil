"use client";
// Vendored from @magicui/shimmer-button (MIT) — registry JSON fetched from
// https://magicui.design/r/shimmer-button.json (ISSUE-085). Adapted for WASIL:
//  - token colors: upstream hardcoded #ffffff / rgba(0,0,0,1) / white-alpha hex
//    replaced by var(--primary) / var(--primary-foreground) (+ color-mix inset
//    glows) — theme-adaptive, no raw palette values.
//  - hover-gated motion: upstream loops the shimmer continuously; here the
//    sweep runs on hover only (group-hover:animate-*) so it reads as
//    interaction feedback — a surface keeps its single authored moment
//    (ISSUE-082 motion law). Unhovered / reduced-motion = static primary pill.
//  - upstream keyframes (shimmer-slide / spin-around) are NOT stock Tailwind —
//    registered in globals.css via the --animate-* theme namespace (the
//    Tailwind 4 way; variant forms like group-hover:animate-* compile only
//    from theme tokens, not plain @layer classes). Consumers of the registry
//    item must copy that block — see registry/dist/wasil-shimmer-button.json
//    docs.
//  - repaired upstream class corruption ("ask:none]") and replaced
//    `@container-[size]` with [container-type:size] (valid CSS; the cqw/cqh
//    units in the keyframes require it).
//  - kit parity: function component + React.ComponentPropsWithoutRef (no
//    forwardRef), data-slot, focus-visible ring grammar, disabled states,
//    svg auto-sizing, aria-hidden on all decorative layers.

import * as React from "react";
import { cn } from "@/lib/utils";

export interface ShimmerButtonProps extends React.ComponentPropsWithoutRef<"button"> {
  shimmerColor?: string;
  shimmerSize?: string;
  borderRadius?: string;
  shimmerDuration?: string;
  background?: string;
}

export function ShimmerButton({
  // Light glint derived from tokens: primary-foreground is near-black in light
  // mode, so mixing toward white keeps the streak visible on the primary fill
  // in BOTH themes (same derivation pattern as the hero's .gradient-text
  // accent — formerly .gradient-pan before its pan loop was removed, ISSUE-089).
  shimmerColor = "color-mix(in oklab, var(--primary-foreground) 20%, white)",
  shimmerSize = "0.05em",
  shimmerDuration = "3s",
  borderRadius = "100px",
  background = "var(--primary)",
  className,
  children,
  ...props
}: ShimmerButtonProps) {
  return (
    <button
      data-slot="shimmer-button"
      style={
        {
          "--spread": "90deg",
          "--shimmer-color": shimmerColor,
          "--radius": borderRadius,
          "--speed": shimmerDuration,
          "--cut": shimmerSize,
          "--bg": background,
          // Inset sheen glows — upstream hardcoded #ffffff1f / #ffffff3f.
          "--glow": "color-mix(in oklab, var(--primary-foreground) 12%, transparent)",
          "--glow-strong": "color-mix(in oklab, var(--primary-foreground) 25%, transparent)",
        } as React.CSSProperties
      }
      className={cn(
        "group relative z-0 inline-flex shrink-0 items-center justify-center gap-2 overflow-hidden font-medium whitespace-nowrap text-primary-foreground outline-none [background:var(--bg)] [border-radius:var(--radius)] border border-primary-foreground/15",
        "transition-all duration-300 ease-in-out active:translate-y-px",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "disabled:pointer-events-none disabled:opacity-50",
        "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      {/* Spark container — rotating conic light clipped to a hairline ring at
          the button edge by the backdrop below + overflow-hidden. Decorative. */}
      <div
        aria-hidden
        className="-z-30 absolute inset-0 overflow-visible [container-type:size] blur-[2px]"
      >
        <div className="group-hover:animate-shimmer-slide absolute inset-0 aspect-square h-[100cqh] rounded-none">
          <div className="group-hover:animate-spin-around absolute -inset-full w-auto rotate-0 [translate:0_0] [background:conic-gradient(from_calc(270deg-(var(--spread)*0.5)),transparent_0,var(--shimmer-color)_var(--spread),transparent_var(--spread))]" />
        </div>
      </div>
      {children}

      {/* Highlight — inset sheen deepens on hover, press. Decorative. */}
      <div
        aria-hidden
        className="absolute inset-0 size-full shadow-[inset_0_-8px_10px_var(--glow)] transition-all duration-300 ease-in-out group-hover:shadow-[inset_0_-6px_10px_var(--glow-strong)] group-active:shadow-[inset_0_-10px_10px_var(--glow-strong)]"
      />

      {/* Backdrop — covers the spark except the hairline cut at the edge. */}
      <div
        aria-hidden
        className="absolute inset-(--cut) -z-20 [background:var(--bg)] [border-radius:var(--radius)]"
      />
    </button>
  );
}
