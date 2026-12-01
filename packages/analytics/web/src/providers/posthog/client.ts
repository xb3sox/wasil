import { env } from "./env";

import type { PostHog } from "posthog-js";

/**
 * posthog-js is fetched only after the visitor grants measurement consent (the
 * Provider schedules it), so it stays out of every page's first-load JS. Until
 * then the helpers below are no-ops: nothing is loaded, stored or sent.
 */
let client: PostHog | undefined;
let loading: Promise<PostHog> | undefined;
let initScheduled = false;
const pendingReadyCallbacks: Array<(posthog: PostHog) => void> = [];

const flushReadyCallbacks = (posthog: PostHog) => {
  for (const callback of pendingReadyCallbacks.splice(0)) {
    callback(posthog);
  }
};

const getInitOptions = () => ({
  api_host: env.NEXT_PUBLIC_POSTHOG_HOST,
  person_profiles: "always" as const,
  capture_pageview: false,
  autocapture: false,
  disable_external_dependency_loading: true,
  disable_session_recording: true,
  opt_out_capturing_by_default: true,
  opt_out_persistence_by_default: true,
  loaded: () => {
    if (client) {
      flushReadyCallbacks(client);
    }
  },
});

/** The loaded client, or undefined while consent has not started it. */
export const getPostHog = () => client;

const start = async (key: string) => {
  try {
    loading ??= import("posthog-js").then(({ posthog }) => (client = posthog));
    const posthog = await loading;

    if (!posthog.__loaded) {
      posthog.init(key, getInitOptions());
    }
    // Initialised elsewhere first (monitoring): `loaded` will not fire again.
    if (posthog.__loaded) {
      flushReadyCallbacks(posthog);
    }
  } catch {
    loading = undefined;
    initScheduled = false;
  }
};

export const initPostHog = () => {
  const key = env.NEXT_PUBLIC_POSTHOG_KEY;
  if (typeof window === "undefined" || !key) {
    return;
  }

  void start(key);
};

export const resetPostHog = () => {
  if (!client?.__loaded) {
    return;
  }

  const hasOptedOut = client.has_opted_out_capturing();
  const hasOptedIn = client.has_opted_in_capturing();

  client.reset();

  if (hasOptedOut) {
    client.opt_out_capturing();
  } else if (hasOptedIn) {
    client.opt_in_capturing({ captureEventName: false });
  }
};

export const schedulePostHogInit = () => {
  if (typeof window === "undefined" || initScheduled || client?.__loaded) {
    return;
  }

  initScheduled = true;

  const run = () => initPostHog();

  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(run, { timeout: 4000 });
  } else {
    setTimeout(run, 2000);
  }
};

/** Whether consent has started loading PostHog on this page. */
export const hasPostHogStarted = () => initScheduled || loading !== undefined;

/**
 * Runs `callback` once PostHog is initialised, without starting it: only the
 * consent-gated Provider loads PostHog.
 */
export const whenPostHogReady = (callback: (posthog: PostHog) => void) => {
  // No key: PostHog never loads, so the callback would only pile up.
  if (typeof window === "undefined" || !env.NEXT_PUBLIC_POSTHOG_KEY) {
    return;
  }

  if (client?.__loaded) {
    callback(client);
    return;
  }

  pendingReadyCallbacks.push(callback);
};

/** Runs `callback` once PostHog is initialised, starting it if needed. */
export const onPostHogReady = (callback: (posthog: PostHog) => void) => {
  whenPostHogReady(callback);
  schedulePostHogInit();
};
