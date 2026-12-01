"use client";

import { useConsent } from "@c15t/nextjs";
import { useEffect, useLayoutEffect, useState } from "react";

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

  // Withdrawal must take effect in the same commit: a passive effect could run
  // after an in-flight posthog-js import has already initialised it.
  useLayoutEffect(() => {
    if (!consented) {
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
    const start = async () => {
      // Monitoring initialises PostHog first, as it did when it ran eagerly;
      // analytics is enabled only once that has finished.
      await initializeMonitoring();
      if (!isCancelled) {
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
