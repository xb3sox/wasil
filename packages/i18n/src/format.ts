/**
 * Locale tags for `Intl` formatting, ported from the legacy app
 * (`src/lib/format.ts`, issue #78): Latin digits in Arabic, Gregorian
 * calendar pinned for full dates, Asia/Riyadh by default.
 */

const RIYADH = "Asia/Riyadh";

/** Locale tag for numbers (Latin digits in Arabic). */
export const numberLocale = (lang: string): string =>
  lang === "ar" ? "ar-SA-u-nu-latn" : "en-US";

/**
 * Locale tag for calendar-agnostic date/time parts (e.g. time of day). Not
 * for full dates: a bare ar-SA tag can resolve to the Hijri calendar.
 */
export const dateLocale = (lang: string): string =>
  lang === "ar" ? "ar-SA-u-nu-latn" : "en-GB";

/** Locale tag for full dates, Gregorian calendar pinned. */
export const gregorianLocale = (lang: string): string =>
  lang === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB";

/** A date as "26 Dec 2025" (or its Arabic form), in Asia/Riyadh. */
export const formatDate = (
  value: string | Date,
  lang: string,
  timeZone: string = RIYADH,
): string =>
  new Intl.DateTimeFormat(gregorianLocale(lang), {
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(typeof value === "string" ? new Date(value) : value);
