import { defineEnv } from "envin";
import * as z from "zod";

import { envConfig, NodeEnv } from "@workspace/shared/constants";

import type { Preset } from "envin/types";

export const preset = {
  id: "auth",
  server: {
    BETTER_AUTH_SECRET: z.string(),

    APPLE_CLIENT_ID: z.string().optional().default(""),
    APPLE_CLIENT_SECRET: z.string().optional().default(""),
    APPLE_APP_BUNDLE_IDENTIFIER: z.string().optional().default(""),
    GOOGLE_CLIENT_ID: z.string().optional().default(""),
    GOOGLE_CLIENT_SECRET: z.string().optional().default(""),
    GITHUB_CLIENT_ID: z.string().optional().default(""),
    GITHUB_CLIENT_SECRET: z.string().optional().default(""),

    /** Register the Better Auth anonymous plugin. Keep in sync with NEXT_PUBLIC_AUTH_ANONYMOUS. */
    AUTH_ANONYMOUS: z.stringbool().optional().default(false),

    /**
     * Test-only: multiplies the password endpoint rate limits (sign-in,
     * sign-up, password reset) for E2E runs that sign in repeatedly from one
     * address. Ignored unless URL (the app URL) is a localhost URL.
     * Leave unset (1) everywhere else.
     */
    AUTH_RATE_LIMIT_MULTIPLIER: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .default(1),

    SEED_EMAIL: z.email().optional().default("me@turbostarter.dev"),
    SEED_PASSWORD: z.string().optional().default("Pa$$w0rd"),
  },
} as const satisfies Preset;

export const env = defineEnv({
  ...envConfig,
  ...preset,
  shared: {
    NODE_ENV: z.enum(NodeEnv).default(NodeEnv.DEVELOPMENT),
  },
});
