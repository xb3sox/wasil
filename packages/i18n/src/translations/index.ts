import { ar } from "./ar";
import { en } from "./en";

import type { config } from "../config";

// `en` is the source of truth for typed keys (see typings/i18n.d.ts); `ar` adds
// the extra plural forms Arabic needs, so the locales are not type-identical.
export const translations = {
  ar,
  en,
} as const satisfies Record<(typeof config.locales)[number], unknown>;
