import { describe, expect, it } from "vitest";

import { normalizeInquiryQuestion } from "./inquiry";

describe("normalizeInquiryQuestion", () => {
  it("groups the same question asked with different case, spacing and punctuation", () => {
    const key = normalizeInquiryQuestion("What are your opening hours?");
    expect(normalizeInquiryQuestion("  what are your OPENING hours??  ")).toBe(
      key,
    );
    expect(normalizeInquiryQuestion("What are your opening hours !")).toBe(key);
    expect(normalizeInquiryQuestion("What are your opening, hours")).toBe(key);
  });

  it("groups Arabic spelling variants (diacritics, tatweel, alef, taa marbuta)", () => {
    const key = normalizeInquiryQuestion("ما هي ساعات العمل؟");
    expect(normalizeInquiryQuestion("ما هيَ ساعـات العمل ؟")).toBe(key);
    expect(normalizeInquiryQuestion("كم سعر الإشتراك")).toBe(
      normalizeInquiryQuestion("كم سعر الاشتراك؟"),
    );
    expect(normalizeInquiryQuestion("ما هي مدة التوصيلة")).toBe(
      normalizeInquiryQuestion("ما هي مده التوصيله"),
    );
  });

  it("keeps different questions apart and caps the key length", () => {
    expect(normalizeInquiryQuestion("Do you ship to Riyadh?")).not.toBe(
      normalizeInquiryQuestion("Do you ship to Jeddah?"),
    );
    expect(
      normalizeInquiryQuestion("a ".repeat(600)).length,
    ).toBeLessThanOrEqual(500);
  });

  it("returns an empty key for punctuation-only input", () => {
    expect(normalizeInquiryQuestion(" ?! ؟ ")).toBe("");
  });
});
