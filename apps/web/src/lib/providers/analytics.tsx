"use client";

import { useConsent } from "@c15t/nextjs";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Provider } from "@workspace/analytics-web";
import {
  disable as disableMonitoring,
  initialize as initializeMonitoring,
} from "@workspace/monitoring-web";

/**
 * Starts PostHog (monitoring, then analytics) only once the visitor grants
 * measurement consent, and only after the page has loaded and gone idle, so
 * posthog-js is never part of first-load JS. Identity is set by
 * `SessionProviders` in the signed-in segments.
 */
export const AnalyticsProvider = ({
  children,
  nonce,
}: {
  children: React.ReactNode;
  /** CSP nonce for providers that load a <script> tag. */
  nonce?: string;
}) => {
  const consented = useConsent("measurement");
  const [isStarted, setIsStarted] = useState(false);
  /** Bumped on withdrawal; a scheduled start from an earlier grant checks it. */
  const grant = useRef(0);

  // Withdrawal must take effect in the same commit: a passive effect (or its
  // cleanup) could run after an in-flight import or a scheduled start.
  useLayoutEffect(() => {
    if (!consented) {
      grant.current += 1;
      disableMonitoring();
    }
  }, [consented]);

  useEffect(() => {
    if (!consented) {
      return;
    }

    if (isStarted) {
      // Granted again after a withdrawal (a no-op once initialised).
      void initializeMonitoring();
      return;
    }

    let isCancelled = false;
    const token = grant.current;
    const start = async () => {
      if (grant.current !== token) {
        return;
      }
      // Monitoring initialises PostHog first, as it did when it ran eagerly;
      // analytics is enabled only once that has finished.
      await initializeMonitoring();
      if (!isCancelled && grant.current === token) {
        setIsStarted(true);
      }
    };
    const cancel = afterLoadIdle(() => void start());

    return () => {
      isCancelled = true;
      cancel();
    };
  }, [consented, isStarted]);

  return (
    <Provider enabled={consented && isStarted} nonce={nonce}>
      {children}
    </Provider>
  );
};

/** Runs `callback` once the page has loaded and the main thread is idle. */
const afterLoadIdle = (callback: () => void) => {
  let cancel: (() => void) | undefined;

  const schedule = () => {
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(callback, { timeout: 4000 });
      cancel = () => window.cancelIdleCallback(id);
    } else {
      const id = window.setTimeout(callback, 2000);
      cancel = () => window.clearTimeout(id);
    }
  };

  if (document.readyState === "complete") {
    schedule();
  } else {
    window.addEventListener("load", schedule, { once: true });
    cancel = () => window.removeEventListener("load", schedule);
  }

  return () => cancel?.();
};
