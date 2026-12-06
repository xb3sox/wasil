"use client";

import { useEffect } from "react";

/**
 * Lands hash links on their section. The browser scrolls to a fragment using
 * the `Deferred` placeholder heights; `:target` then renders every block at
 * its real height (see `Deferred`), which can move the section under the
 * sticky header when fonts or wrapping make the real heights differ.
 * Chromium settles within a couple of frames; on WebKit and Firefox at 375px
 * the reveal and reflow land later, so one re-land is not enough: watch the
 * target's place in the document and scroll it into view again whenever
 * layout moves it (its `scroll-margin-top` keeps it clear of the header),
 * until it holds still for a few frames, the user takes over, or about a
 * second passes. Watching the document position, not the viewport, keeps an
 * in-flight smooth scroll from being restarted every frame. Does nothing
 * without a hash, so the normal first load is untouched.
 */
export function HashScroll() {
  useEffect(() => {
    let frame = 0;
    let last = Number.NaN;
    let tries = 0;
    let still = 0;
    let tookOver = false;
    const events = ["wheel", "touchstart", "keydown"] as const;

    const settle = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      const target = id ? document.getElementById(id) : null;
      if (!target || tookOver || tries++ > MAX_FRAMES) return;
      const top = target.getBoundingClientRect().top + window.scrollY;
      // Sub-pixel jitter (fractional scrollY / rect on high-DPI or iOS) is
      // not movement; treating it as such would restart a smooth scroll.
      if (Math.abs(top - last) < MOVE_TOLERANCE_PX) {
        still += 1;
        if (still >= STILL_FRAMES) return;
      } else {
        // First pass, or layout moved the target: land it again.
        last = Math.round(top);
        still = 0;
        target.scrollIntoView();
      }
      frame = requestAnimationFrame(settle);
    };

    const land = () => {
      cancelAnimationFrame(frame);
      last = Number.NaN;
      still = 0;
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

/** Never fight the page for longer than about a second (60 frames). */
const MAX_FRAMES = 60;
/** Position changes smaller than this are rounding, not layout moving. */
const MOVE_TOLERANCE_PX = 1;
/** Frames the target must hold still before landing counts as done. */
const STILL_FRAMES = 10;
