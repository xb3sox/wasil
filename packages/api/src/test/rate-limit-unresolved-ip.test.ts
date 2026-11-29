import { Hono } from "hono";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { and, eq } from "@workspace/db";
import { rateLimitBucket } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { NodeEnv } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import {
  createGlobalIpRateLimitMiddleware,
  rateLimitIpKey,
} from "../modules/abuse/rate-limiter";

vi.mock("../env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../env")>();
  return {
    env: {
      ...actual.env,
      NODE_ENV: NodeEnv.PRODUCTION,
      TRUSTED_PROXY_PROVIDER: "none",
    },
  };
});

const UNRESOLVED_KEY = "global:ip:unresolved";
// A day-long window keeps a window boundary from landing mid-test.
const WINDOW_MS = 86_400_000;

const clearUnresolvedBucket = () =>
  db
    .delete(rateLimitBucket)
    .where(
      and(
        eq(rateLimitBucket.scope, "ip"),
        eq(rateLimitBucket.key, UNRESOLVED_KEY),
      ),
    );

describe("unresolved client IP in production", () => {
  beforeAll(clearUnresolvedBucket);
  afterAll(clearUnresolvedBucket);

  it("maps unresolved clients to one shared bucket instead of skipping", () => {
    expect(rateLimitIpKey(null)).toBe("unresolved");
    expect(rateLimitIpKey("203.0.113.7")).toBe("203.0.113.7");
  });

  it("rate limits requests whose IP cannot be resolved", async () => {
    const app = new Hono()
      .use(createGlobalIpRateLimitMiddleware({ limit: 2, windowMs: WINDOW_MS }))
      .get("/ping", (c) => c.text("ok"))
      .onError((error, c) =>
        c.text(
          "error",
          error instanceof HttpException && error.status === 429 ? 429 : 500,
        ),
      );

    // Provider "none" trusts only the socket address (absent here), so a
    // spoofed X-Forwarded-For cannot escape the shared bucket.
    const request = (ip: string) =>
      app.request("http://localhost/ping", {
        headers: { "x-forwarded-for": ip },
      });

    expect((await request("198.51.100.1")).status).toBe(200);
    expect((await request("198.51.100.2")).status).toBe(200);
    expect((await request("198.51.100.3")).status).toBe(429);
  });
});
