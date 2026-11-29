import { defineEnv } from "envin";
import * as z from "zod";

import { envConfig } from "@workspace/shared/constants";

import type { Preset } from "envin/types";

/**
 * Only part of the app env when Moyasar is the selected provider
 * (`providers/index.ts` + `providers/env.ts`), so a Stripe deployment and CI
 * never need these. Once selected, a missing or malformed key fails startup.
 * Test keys (`sk_test_`/`pk_test_`) run the same code path against Moyasar's
 * test environment; the key alone decides the mode.
 */
export const preset = {
  id: "moyasar",
  server: {
    MOYASAR_SECRET_KEY: z.string().regex(/^sk_(test|live)_\S+$/),
    // Not used by the hosted invoice flow; reserved for an embedded payment form.
    MOYASAR_PUBLISHABLE_KEY: z
      .string()
      .regex(/^pk_(test|live)_\S+$/)
      .optional(),
    // The `secret_token` set on the Moyasar dashboard webhook.
    MOYASAR_WEBHOOK_SECRET: z.string().min(16),
  },
} as const satisfies Preset;

export const env = defineEnv({
  ...envConfig,
  ...preset,
});
