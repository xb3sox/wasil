"use client";

import { useEffect } from "react";

/** The element widget.js mounts its launcher in (apps/web/widget/src/index.ts). */
const WIDGET_ROOT_ID = "wasil-widget-root";

/**
 * widget.js boots once per document and stays loaded across client-side
 * navigation. While no page that embeds it is shown, its root is taken out of
 * the document, then put back as it was (open conversation included).
 */
let shown = 0;
let parked: HTMLElement | null = null;
let observer: MutationObserver | null = null;

export const SupportWidgetPresence = () => {
  useEffect(() => {
    shown += 1;
    observer?.disconnect();
    if (parked && !document.getElementById(WIDGET_ROOT_ID)) {
      document.body.append(parked);
    }
    parked = null;

    return () => {
      shown -= 1;
      // After the commit: the next page may show the widget too.
      queueMicrotask(hideWhenLeft);
    };
  }, []);

  return null;
};

const park = () => {
  if (shown > 0) return;
  const root = document.getElementById(WIDGET_ROOT_ID);
  if (!root) return;
  parked = root;
  root.remove();
};

const hideWhenLeft = () => {
  if (shown > 0) return;
  park();
  // The launcher mounts when the browser is idle, maybe after the visitor left.
  observer ??= new MutationObserver(park);
  observer.observe(document.body, { childList: true });
};
