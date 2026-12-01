"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";

import {
  getPostHog,
  hasPostHogStarted,
  onPostHogReady,
  resetPostHog,
  schedulePostHogInit,
  whenPostHogReady,
} from "./client";

import type { AnalyticsProviderClientStrategy } from "@workspace/analytics";

const PageView = dynamic(
  () => import("./page-view").then((mod) => mod.PageView),
  {
    ssr: false,
  },
);

export const strategy = {
  Provider: ({ children, enabled = true }) => {
    useEffect(() => {
      if (!enabled) {
        // Never loaded without consent; once loaded, a withdrawal opts out.
        const posthog = getPostHog();
        if (posthog?.__loaded && !posthog.has_opted_out_capturing()) {
          posthog.opt_out_capturing();
        }
        return;
      }

      schedulePostHogInit();
      onPostHogReady((posthog) => {
        if (!posthog.has_opted_in_capturing()) {
          posthog.opt_in_capturing();
        }
      });
    }, [enabled]);

    return (
      <>
        {children}
        {enabled ? <PageView /> : null}
      </>
    );
  },
  // Calls before consent starts PostHog are dropped (an opted-out PostHog
  // would drop them too); identify waits, since it follows the session.
  track: (event, properties) => {
    if (!hasPostHogStarted()) {
      return;
    }

    whenPostHogReady((posthog) => posthog.capture(event, properties));
  },
  identify: (userId, traits) => {
    whenPostHogReady((posthog) => posthog.identify(userId, traits));
  },
  reset: () => {
    resetPostHog();
  },
} satisfies AnalyticsProviderClientStrategy;
