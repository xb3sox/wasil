import type { BillingProvider } from "./types";

export type { BillingProvider };

/**
 * The billing provider this build uses: the one `providers/index.ts` and
 * `providers/env.ts` re-export (both assert they agree with it at compile
 * time). It has no runtime imports and reads no env, so the production
 * configuration guard and the worker can import it safely.
 *
 * To switch providers, change this value and point those two files at the
 * same provider folder.
 */
export const SELECTED_BILLING_PROVIDER = "moyasar" satisfies BillingProvider;
