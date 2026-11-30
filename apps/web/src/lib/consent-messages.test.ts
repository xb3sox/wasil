import { translations as stockEn } from "@c15t/translations/en";
import { describe, expect, it } from "vitest";

import { consentMessages, getConsentMessages } from "./consent-messages";

const flatten = (
  value: unknown,
  prefix = "",
  out: Record<string, string> = {},
): Record<string, string> => {
  if (typeof value === "string") out[prefix] = value;
  if (typeof value !== "object" || value === null) return out;
  for (const [key, child] of Object.entries(value)) {
    flatten(child, prefix ? `${prefix}.${key}` : key, out);
  }
  return out;
};

const placeholders = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)]
    .map((match) => match[1] ?? "")
    .toSorted((a, b) => a.localeCompare(b));

const stock = flatten(stockEn);

describe.each(Object.entries(consentMessages))(
  "%s consent messages",
  (_, messages) => {
    const flat = flatten(messages);

    it("has exactly the stock English keys", () => {
      expect(Object.keys(flat).toSorted()).toEqual(
        Object.keys(stock).toSorted(),
      );
    });

    it("keeps every placeholder", () => {
      const mismatched = Object.entries(flat).filter(
        ([key, text]) =>
          placeholders(text).join() !== placeholders(stock[key] ?? "").join(),
      );
      expect(mismatched).toEqual([]);
    });

    it("has no empty strings", () => {
      const empty = Object.entries(flat).filter(([, text]) => !text.trim());
      expect(empty).toEqual([]);
    });
  },
);

describe("visible banner copy", () => {
  it("does not promise ads or personalisation the product does not do", () => {
    for (const messages of Object.values(consentMessages)) {
      const { description, noticeDescription } = messages.cookieBanner;
      expect(`${description} ${noticeDescription}`).not.toMatch(
        /personali[sz]|\bads\b|إعلان|مخصّص/i,
      );
    }
  });
});

describe("getConsentMessages", () => {
  it("returns only the active locale's bundle", () => {
    expect(Object.keys(getConsentMessages("ar"))).toEqual(["ar"]);
    expect(getConsentMessages("ar").ar).toBe(consentMessages.ar);
  });

  it("falls back to English for an unknown locale", () => {
    expect(getConsentMessages("fr")).toEqual({ en: consentMessages.en });
    expect(getConsentMessages("toString")).toEqual({ en: consentMessages.en });
  });
});
