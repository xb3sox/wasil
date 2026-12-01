import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

let finishSignOut = () => {};
const signOut = vi.fn<() => Promise<{ success: boolean }>>(
  () =>
    new Promise((resolve) => {
      finishSignOut = () => resolve({ success: true });
    }),
);
const reset = vi.fn<() => void>();

vi.mock("~/lib/auth/client", () => ({ authClient: { signOut } }));
vi.mock("@workspace/analytics-web", () => ({ reset }));

describe("auth sign-out mutation", () => {
  it("clears the analytics identity once signed out", async () => {
    const { auth } = await import("./api");

    const mutationFn = auth.mutations.signOut.mutationFn;
    const pending = mutationFn?.(undefined, {
      client: new QueryClient(),
      meta: undefined,
      mutationKey: ["auth", "signOut"],
    });
    await Promise.resolve();

    // Still signing out: the identity must not be cleared yet.
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(reset).not.toHaveBeenCalled();

    finishSignOut();
    await pending;

    expect(reset).toHaveBeenCalledTimes(1);
  });
});
