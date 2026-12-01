// @vitest-environment jsdom
import { act, useEffect, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

import { AnalyticsProvider } from "./analytics";

const { consent, disable, initialize } = vi.hoisted(() => ({
  consent: { measurement: true },
  disable: vi.fn<() => void>(),
  // Never resolves: monitoring is still starting when consent is withdrawn.
  initialize: vi.fn<() => Promise<void>>(() => new Promise(() => {})),
}));

vi.mock("@c15t/nextjs", () => ({ useConsent: () => consent.measurement }));
vi.mock("@workspace/analytics-web", () => ({
  Provider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@workspace/monitoring-web", () => ({ disable, initialize }));

/** A child passive effect: runs after every layout effect of the commit. */
const Probe = ({
  isConsented,
  seen,
}: {
  isConsented: boolean;
  seen: string[];
}) => {
  useEffect(() => {
    seen.push(`${isConsented}:${disable.mock.calls.length}`);
  }, [isConsented, seen]);
  return null;
};

/** Fires the captured idle callback inside the commit, after the provider's
 * layout effects and before any passive cleanup (a later sibling). */
const FireIdle = ({
  isConsented,
  idle,
}: {
  isConsented: boolean;
  idle: { callback?: () => void };
}) => {
  useLayoutEffect(() => {
    if (!isConsented) {
      idle.callback?.();
    }
  }, [isConsented, idle]);
  return null;
};

describe("AnalyticsProvider consent withdrawal", () => {
  it("disables monitoring in the withdrawal commit, before passive effects", async () => {
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    const root = createRoot(document.createElement("div"));
    const seen: string[] = [];
    const render = () =>
      root.render(
        <AnalyticsProvider>
          <Probe isConsented={consent.measurement} seen={seen} />
        </AnalyticsProvider>,
      );

    await act(async () => render());
    expect(disable).not.toHaveBeenCalled();

    consent.measurement = false;
    await act(async () => render());

    // The probe's passive effect already saw the disable call.
    expect(seen).toEqual(["true:0", "false:1"]);
    await act(async () => root.unmount());
  });

  it("ignores a start scheduled before the withdrawal that fires in its commit", async () => {
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    consent.measurement = true;
    disable.mockClear();
    initialize.mockClear();
    const idle: { callback?: () => void } = {};
    vi.stubGlobal("requestIdleCallback", (callback: () => void) => {
      idle.callback = callback;
      return 1;
    });
    vi.stubGlobal("cancelIdleCallback", () => {});
    const root = createRoot(document.createElement("div"));
    const render = () =>
      root.render(
        <>
          <AnalyticsProvider>{null}</AnalyticsProvider>
          <FireIdle isConsented={consent.measurement} idle={idle} />
        </>,
      );

    await act(async () => render());
    expect(idle.callback).toBeDefined();

    consent.measurement = false;
    await act(async () => render());

    expect(disable).toHaveBeenCalledTimes(1);
    expect(initialize).not.toHaveBeenCalled();
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });
});
