"use client";

import { useEffect, useRef } from "react";

import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";

import type { ReactNode } from "react";

type Trigger = "load" | "view";

const REDUCED = "(prefers-reduced-motion: reduce)";

/**
 * Stage for a server-rendered chat scene. The scene is in its final state in
 * the HTML (the "poster"); this island only adds `data-live`, which starts the
 * CSS timeline in globals.css. `load` starts after the page has loaded and
 * the main thread is idle (the hero), `view` once the stage scrolls into view.
 * Under reduced motion it never starts. Optional replay control.
 */
export function ChatStage({
  trigger,
  replayLabel,
  replayClassName,
  className,
  children,
}: {
  trigger: Trigger;
  replayLabel?: string;
  replayClassName?: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || window.matchMedia(REDUCED).matches) return;
    // Re-checked at start: the preference can change while load/idle/view is pending.
    const start = () => {
      if (window.matchMedia(REDUCED).matches) return;
      element.setAttribute("data-live", "");
    };

    if (trigger === "view") {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            start();
            observer.disconnect();
          }
        },
        { threshold: 0.35 },
      );
      observer.observe(element);
      return () => observer.disconnect();
    }

    // requestIdleCallback is missing in older Safari; a short timeout stands in.
    const hasIdle = typeof window.requestIdleCallback === "function";
    let idle: number | undefined;
    const schedule = () => {
      idle = hasIdle
        ? window.requestIdleCallback(start, { timeout: 1500 })
        : window.setTimeout(start, 300);
    };
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
    return () => {
      window.removeEventListener("load", schedule);
      if (idle === undefined) return;
      if (hasIdle) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  }, [trigger]);

  const replay = () => {
    const element = ref.current;
    if (!element || window.matchMedia(REDUCED).matches) return;
    element.removeAttribute("data-live");
    // Force a style flush so the animations restart from their first frame.
    void element.offsetWidth;
    element.setAttribute("data-live", "");
  };

  return (
    <div ref={ref} className={cn("relative", className)}>
      {children}
      {replayLabel ? (
        <button
          type="button"
          onClick={replay}
          className={cn(
            "text-muted-foreground hover:text-foreground hover:bg-background/70 focus-visible:outline-ring absolute z-10 inline-flex size-9 items-center justify-center rounded-full transition-colors duration-(--duration-micro) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid motion-reduce:hidden pointer-coarse:size-11",
            replayClassName,
          )}
          aria-label={replayLabel}
          title={replayLabel}
        >
          <Icons.RotateCcw aria-hidden className="size-4" />
        </button>
      ) : null}
    </div>
  );
}
