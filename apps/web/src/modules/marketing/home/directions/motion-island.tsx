"use client";

import { useEffect } from "react";

const REDUCED = "(prefers-reduced-motion: reduce)";

/**
 * Dev-only landing directions (#271 follow-up). Turns motion on for the
 * whole page (`html[data-motion]`, value "force" when forced) unless the visitor prefers reduced
 * motion; `?motion=force` ignores that preference so the owner can see the
 * motion over Remote Desktop. Then marks every `[data-io]` element:
 * `data-seen` once it first enters the viewport (entrances) and `data-in`
 * while it is on screen (loops pause off screen). Videos inside follow.
 * Without this script every scene renders in its final state.
 */
export function MotionIsland() {
  useEffect(() => {
    const root = document.documentElement;
    const isForced =
      new URLSearchParams(window.location.search).get("motion") === "force";
    if (!isForced && window.matchMedia(REDUCED).matches) return;
    root.dataset.motion = isForced ? "force" : "on";

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const element = entry.target as HTMLElement;
          const videos = element.querySelectorAll("video");
          if (entry.isIntersecting) {
            element.setAttribute("data-seen", "");
            element.setAttribute("data-in", "");
            videos.forEach((video) => void video.play().catch(() => null));
          } else {
            element.removeAttribute("data-in");
            videos.forEach((video) => video.pause());
          }
        }
      },
      { threshold: 0.25 },
    );
    document
      .querySelectorAll("[data-io]")
      .forEach((element) => observer.observe(element));

    return () => {
      observer.disconnect();
      delete root.dataset.motion;
    };
  }, []);

  return null;
}
