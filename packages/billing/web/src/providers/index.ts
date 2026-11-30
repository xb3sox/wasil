import { strategy } from "./moyasar";

import type { SELECTED_BILLING_PROVIDER } from "./selected";

export * from "./moyasar";

// Fails to compile when the re-exported strategy is not the selected provider.
strategy.provider satisfies typeof SELECTED_BILLING_PROVIDER;
