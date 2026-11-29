import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth/minimal";
import { afterAll, describe, expect, it } from "vitest";

import { and, eq } from "@workspace/db";
import * as schema from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { env } from "../../env";
import {
  authRateLimit,
  CLIENT_IP_HEADER,
  normalizeAuthRateLimitKey,
} from "../rate-limit";

const BASE_URL = "http://localhost:3000";
const SIGN_IN_PATH = "/sign-in/email" as const;

// A random private IP per run keeps this run's buckets apart in the shared DB.
const CLIENT_IP = `10.${Math.floor(Math.random() * 256)}.${Math.floor(
  Math.random() * 256,
)}.${1 + Math.floor(Math.random() * 254)}`;

// Two independent Better Auth instances, as two app replicas would be.
const createInstance = () =>
  betterAuth({
    baseURL: BASE_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: { enabled: true },
    rateLimit: { ...authRateLimit, enabled: true },
    advanced: { ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] } },
  });

const signIn = (instance: ReturnType<typeof createInstance>) =>
  instance.handler(
    new Request(`${BASE_URL}/api/auth${SIGN_IN_PATH}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: BASE_URL,
        [CLIENT_IP_HEADER]: CLIENT_IP,
      },
      body: JSON.stringify({
        email: `rate-limit-${crypto.randomUUID()}@example.com`,
        password: "WrongPassword123!",
      }),
    }),
  );

const bucketWhere = and(
  eq(schema.rateLimitBucket.scope, "auth"),
  eq(schema.rateLimitBucket.key, `${CLIENT_IP}|${SIGN_IN_PATH}`),
);

afterAll(async () => {
  await db.delete(schema.rateLimitBucket).where(bucketWhere);
});

describe("Better Auth rate limiting on Postgres", () => {
  it("returns 429 on sign-in after the shared limit across instances", async () => {
    const instances = [createInstance(), createInstance()];
    const { max: limit, window } = authRateLimit.customRules[SIGN_IN_PATH];

    // Fixed windows: start well inside one so the counter cannot reset mid-test.
    const windowMs = window * 1000;
    const msLeft = windowMs - (Date.now() % windowMs);
    if (msLeft < 20_000) {
      await new Promise((resolve) => setTimeout(resolve, msLeft + 50));
    }

    const statuses: number[] = [];
    for (let i = 0; i <= limit; i += 1) {
      const instance = instances[i % 2];
      if (!instance) throw new Error("missing instance");
      statuses.push((await signIn(instance)).status);
    }

    // Wrong credentials until the limit, then the shared limit trips.
    expect(statuses.slice(0, limit)).toEqual(Array(limit).fill(401));
    expect(statuses[limit]).toBe(429);

    const [row] = await db
      .select({ count: schema.rateLimitBucket.count })
      .from(schema.rateLimitBucket)
      .where(bucketWhere);
    expect(row?.count).toBe(limit);
  }, 40_000);
});

describe("normalizeAuthRateLimitKey", () => {
  it("keeps reset tokens out of stored keys", () => {
    expect(normalizeAuthRateLimitKey("10.0.0.1|/reset-password/abc123")).toBe(
      "10.0.0.1|/reset-password/:token",
    );
    expect(normalizeAuthRateLimitKey("10.0.0.1|/reset-password")).toBe(
      "10.0.0.1|/reset-password",
    );
  });
});
