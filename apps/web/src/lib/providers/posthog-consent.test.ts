import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * posthog-js must load only once measurement consent starts it (#94): before
 * that, monitoring and analytics calls are no-ops that import nothing.
 */

const posthog = {
  __loaded: false,
  init: vi.fn<(key: string, options: unknown) => void>(() => {
    posthog.__loaded = true;
  }),
  captureException: vi.fn<(error: unknown) => void>(),
  startExceptionAutocapture: vi.fn<(options: unknown) => void>(),
  identify: vi.fn<(id: string, traits?: unknown) => void>(),
  capture: vi.fn<(event: string, properties?: unknown) => void>(),
  reset: vi.fn<() => void>(),
  has_opted_in_capturing: vi.fn<() => boolean>(() => false),
  has_opted_out_capturing: vi.fn<() => boolean>(() => false),
  opt_in_capturing: vi.fn<() => void>(),
  opt_out_capturing: vi.fn<() => void>(),
};
const imported = vi.fn<() => void>();

vi.mock("posthog-js", () => {
  imported();
  return { posthog };
});

const env = {
  NEXT_PUBLIC_POSTHOG_KEY: "phc_test",
  NEXT_PUBLIC_POSTHOG_HOST: "https://eu.i.posthog.com",
};
vi.mock(
  "../../../../../packages/monitoring/web/src/providers/posthog/env",
  () => ({ env }),
);
vi.mock(
  "../../../../../packages/analytics/web/src/providers/posthog/env",
  () => ({ env }),
);

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const loadModules = async () => {
  const monitoring =
    await import("../../../../../packages/monitoring/web/src/providers/posthog/index");
  const analytics =
    await import("../../../../../packages/analytics/web/src/providers/posthog/index");
  const client =
    await import("../../../../../packages/analytics/web/src/providers/posthog/client");
  return {
    monitoring: monitoring.strategy,
    analytics: analytics.strategy,
    client,
  };
};

describe("PostHog before and after consent", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    posthog.__loaded = false;
    vi.stubGlobal("window", {
      requestIdleCallback: (callback: () => void) => {
        callback();
        return 1;
      },
    });
  });

  it("imports and sends nothing until consent starts it", async () => {
    const { monitoring, analytics } = await loadModules();

    monitoring.captureException(new Error("boom"));
    monitoring.identify({ id: "user-1" });
    analytics.track("signed_up", {});
    analytics.identify("user-1", { email: "a@example.com" });
    analytics.reset();
    await flush();

    expect(imported).not.toHaveBeenCalled();
    expect(posthog.init).not.toHaveBeenCalled();
    expect(posthog.captureException).not.toHaveBeenCalled();
    expect(posthog.capture).not.toHaveBeenCalled();
  });

  it("initialises monitoring first, then applies queued analytics calls", async () => {
    const { monitoring, analytics, client } = await loadModules();

    analytics.identify("user-1", { email: "a@example.com" });
    monitoring.initialize();
    client.onPostHogReady((ph) => ph.opt_in_capturing());
    await flush();

    expect(imported).toHaveBeenCalledTimes(1);
    expect(posthog.init).toHaveBeenCalledTimes(1);
    expect(posthog.init).toHaveBeenCalledWith(
      "phc_test",
      expect.objectContaining({ capture_exceptions: expect.anything() }),
    );
    expect(posthog.identify).toHaveBeenCalledWith("user-1", {
      email: "a@example.com",
    });
    expect(posthog.opt_in_capturing).toHaveBeenCalledTimes(1);

    monitoring.captureException(new Error("boom"));
    analytics.track("signed_up", {});
    await flush();

    expect(posthog.captureException).toHaveBeenCalledTimes(1);
    expect(posthog.capture).toHaveBeenCalledWith("signed_up", {});
  });

  it("uses the analytics defaults when analytics starts PostHog alone", async () => {
    const { client } = await loadModules();

    client.initPostHog();
    await flush();

    expect(posthog.init).toHaveBeenCalledWith(
      "phc_test",
      expect.objectContaining({
        opt_out_capturing_by_default: true,
        opt_out_persistence_by_default: true,
      }),
    );
  });
});
