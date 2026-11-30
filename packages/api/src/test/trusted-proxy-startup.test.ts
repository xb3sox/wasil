import { afterEach, describe, expect, it, vi } from "vitest";

import { NodeEnv } from "@workspace/shared/constants";

const loadLimiterWith = async (provider: string | undefined) => {
  vi.resetModules();
  vi.doMock("../env", () => ({
    env: { NODE_ENV: NodeEnv.PRODUCTION, TRUSTED_PROXY_PROVIDER: provider },
  }));
  vi.doMock("@workspace/shared/constants", async (importOriginal) => {
    const actual =
      await importOriginal<typeof import("@workspace/shared/constants")>();
    return { ...actual, envConfig: { skip: false } };
  });
  return import("../modules/abuse/rate-limiter");
};

afterEach(() => {
  vi.doUnmock("../env");
  vi.doUnmock("@workspace/shared/constants");
  vi.resetModules();
});

describe("TRUSTED_PROXY_PROVIDER in production", () => {
  it("refuses to start without an explicit provider", async () => {
    await expect(loadLimiterWith(undefined)).rejects.toThrow(
      /TRUSTED_PROXY_PROVIDER must be set in production/,
    );
    // The first import of the limiter graph is slow on a cold transform cache.
  }, 30_000);

  it("starts with an explicit provider, including none", async () => {
    await expect(loadLimiterWith("none")).resolves.toBeDefined();
  });

  it("does not gate the worker's WhatsApp outbox (no HTTP limiter import)", async () => {
    vi.resetModules();
    vi.doMock("../env", () => ({
      env: { NODE_ENV: NodeEnv.PRODUCTION, TRUSTED_PROXY_PROVIDER: undefined },
    }));
    vi.doMock("@workspace/shared/constants", async (importOriginal) => {
      const actual =
        await importOriginal<typeof import("@workspace/shared/constants")>();
      return { ...actual, envConfig: { skip: false } };
    });
    await expect(import("../modules/whatsapp/outbox")).resolves.toHaveProperty(
      "processNextWhatsAppSendJob",
    );
  });
});
