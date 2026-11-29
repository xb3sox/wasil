export const Locale = {
  AR: "ar",
  EN: "en",
} as const;

export type Locale = (typeof Locale)[keyof typeof Locale];

export const LocaleLabel: Record<Locale, string> = {
  [Locale.AR]: "العربية",
  [Locale.EN]: "English",
} as const;

export const RtlLocales: ReadonlySet<string> = new Set([Locale.AR]);

export type TextDirection = "ltr" | "rtl";

export const isRTL = (locale?: string): boolean =>
  !!locale && RtlLocales.has(locale);

export const getLanguageDirection = (locale?: string): TextDirection =>
  isRTL(locale) ? "rtl" : "ltr";

export type { TFunction } from "i18next";
