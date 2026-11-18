import { describe, expect, it } from "vitest";
import { billingModeOf } from "@/lib/plans";

/**
 * ISSUE-110 phase 3 — billing truth table (pure). One honest answer per
 * deployment, driven ONLY by credentials + environment:
 *  - live: provider credentials configured (Stripe secret wins in ANY env —
 *    a configured provider means hosted checkout is real).
 *  - sandbox: no credentials, non-production → local activation, no charge.
 *  - unavailable: no credentials IN PRODUCTION → paid activation impossible.
 */
describe("billingModeOf — the three explicit billing states", () => {
  it("live when the provider is configured, regardless of environment", () => {
    expect(billingModeOf(true, true)).toBe("live");
    expect(billingModeOf(true, false)).toBe("live");
  });
  it("sandbox when no provider is configured outside production", () => {
    expect(billingModeOf(false, true)).toBe("sandbox");
  });
  it("unavailable when no provider is configured in production", () => {
    expect(billingModeOf(false, false)).toBe("unavailable");
  });
});
