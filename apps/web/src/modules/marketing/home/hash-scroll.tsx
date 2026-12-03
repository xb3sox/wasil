"use client";

import { useEffect } from "react";

/**
 * Lands hash links on their section. The browser scrolls to a fragment using
 * the `Deferred` placeholder heights; `:target` then renders every block at
 * its real height (see `Deferred`), which can move the section under the
 * sticky header when fonts or wrapping make the real heights differ.
 * Chromium settles within a couple of frames; on WebKit and Firefox at 375px
 * the reveal and reflow land later, so one re-land is not enough: keep
 * landing while the target still moves — each frame scroll it into view
 * (its `scroll-margin-top` keeps it clear of the header) until its position
 * stops changing, the user takes over, or about a second passes. Does
 * nothing without a hash, so the normal first load is untouched.
 */
export function HashScroll() {
  useEffect(() => {
    let frame = 0;
    let last = Number.NaN;
    let tries = 0;
    let tookOver = false;
    const events = ["wheel", "touchstart", "keydown"] as const;

    const settle = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      const target = id ? document.getElementById(id) : null;
      if (!target || tookOver) return;
      const top = target.getBoundingClientRect().top;
      // Stop once the target holds still for a frame (first pass always
      // scrolls), and never fight the page for longer than ~1s.
      if (tries++ > 0 && (top === last || tries > 60)) return;
      last = top;
      target.scrollIntoView();
      frame = requestAnimationFrame(settle);
    };

    const land = () => {
      cancelAnimationFrame(frame);
      last = Number.NaN;
      tries = 0;
      tookOver = false;
      frame = requestAnimationFrame(settle);
    };
    // The user taking the wheel always wins over landing the anchor.
    const stop = () => {
      tookOver = true;
      cancelAnimationFrame(frame);
    };

    land();
    for (const type of events) {
      window.addEventListener(type, stop, { passive: true });
    }
    window.addEventListener("hashchange", land);
    return () => {
      cancelAnimationFrame(frame);
      for (const type of events) {
        window.removeEventListener(type, stop);
      }
      window.removeEventListener("hashchange", land);
    };
  }, []);

  return null;
}
