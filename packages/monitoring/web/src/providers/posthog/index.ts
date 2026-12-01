import { env } from "./env";

import type { MonitoringProviderClientStrategy } from "../types";
import type { PostHog } from "posthog-js";

const exceptionAutocapture = {
  capture_unhandled_errors: true,
  capture_unhandled_rejections: true,
} as const;

/**
 * posthog-js is fetched only once `initialize()` runs (the app calls it after
 * the visitor grants measurement consent), so it stays out of first-load JS.
 * Until then every call is a no-op: nothing is loaded, stored or sent.
 */
let loading: Promise<PostHog> | undefined;

const load = () =>
  (loading ??= import("posthog-js").then(({ posthog }) => posthog));

/** Runs `callback` once posthog-js is loaded; drops it if it never will be. */
const whenLoaded = async (callback: (posthog: PostHog) => void) => {
  if (!loading) {
    return;
  }

  try {
    callback(await loading);
  } catch {
    // A failed chunk load means PostHog is off for this page: nothing to do.
  }
};

const start = async (key: string) => {
  try {
    const posthog = await load();

    if (posthog.__loaded) {
      posthog.startExceptionAutocapture(exceptionAutocapture);
      return;
    }

    posthog.init(key, {
      api_host: env.NEXT_PUBLIC_POSTHOG_HOST,
      capture_exceptions: exceptionAutocapture,
    });
  } catch {
    loading = undefined;
  }
};

const reset = (posthog: PostHog) => {
  if (!posthog.__loaded) {
    return;
  }

  const hasOptedOut = posthog.has_opted_out_capturing();
  const hasOptedIn = posthog.has_opted_in_capturing();

  posthog.reset();

  if (hasOptedOut) {
    posthog.opt_out_capturing();
  } else if (hasOptedIn) {
    posthog.opt_in_capturing({ captureEventName: false });
  }
};

export const strategy = {
  captureException: (exception) => {
    void whenLoaded((posthog) => posthog.captureException(exception));
  },
  identify: <T extends { id: string }>(user: T | null) => {
    void whenLoaded((posthog) => {
      if (user) {
        posthog.identify(user.id);
      } else {
        reset(posthog);
      }
    });
  },
  initialize: () => {
    const key = env.NEXT_PUBLIC_POSTHOG_KEY;
    if (typeof window === "undefined" || !key) {
      return;
    }

    void start(key);
  },
  onRouterTransitionStart: () => {
    /* PostHog does not provide a way to capture router transitions yet */
  },
} satisfies MonitoringProviderClientStrategy;
