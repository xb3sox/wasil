import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

const signOut = vi.fn<() => Promise<{ success: boolean }>>(() =>
  Promise.resolve({ success: true }),
);
const reset = vi.fn<() => void>();

vi.mock("~/lib/auth/client", () => ({ authClient: { signOut } }));
vi.mock("@workspace/analytics-web", () => ({ reset }));

describe("auth sign-out mutation", () => {
  it("clears the analytics identity once signed out", async () => {
    const { auth } = await import("./api");

    const mutationFn = auth.mutations.signOut.mutationFn;
    await mutationFn?.(undefined, {
      client: new QueryClient(),
      meta: undefined,
      mutationKey: ["auth", "signOut"],
    });

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledTimes(1);
    expect(reset.mock.invocationCallOrder[0]).toBeGreaterThan(
      signOut.mock.invocationCallOrder[0] ?? 0,
    );
  });
});
