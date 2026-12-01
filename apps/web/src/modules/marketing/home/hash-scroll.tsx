"use client";

import { useEffect } from "react";

/**
 * Lands hash links on their section. The browser scrolls to a fragment using
 * the `Deferred` placeholder heights; `:target` then renders every block at
 * its real height (see `Deferred`), which can move the section under the
 * sticky header when fonts or wrapping make the real heights differ. After
 * that layout settles (two frames), scroll the target into view once more;
 * its `scroll-margin-top` keeps it clear of the header. Does nothing without
 * a hash, so the normal first load is untouched.
 */
export function HashScroll() {
  useEffect(() => {
    let frame = 0;
    const land = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      const target = id ? document.getElementById(id) : null;
      if (!target) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => target.scrollIntoView());
      });
    };
    land();
    window.addEventListener("hashchange", land);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", land);
    };
  }, []);

  return null;
}
