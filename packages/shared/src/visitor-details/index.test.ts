import { describe, expect, it } from "vitest";

import { checkVisitorDetails, normalizeVisitorEmail } from "./index";

describe("checkVisitorDetails", () => {
  const fields = [
    { key: "name" as const, required: true },
    { key: "email" as const, required: false },
    { key: "phone" as const, required: false },
  ];

  it("normalises valid answers and keeps only the given fields", () => {
    expect(
      checkVisitorDetails([fields[0]!, fields[2]!], {
        name: " Sara ",
        email: "not-asked@example.com",
        phone: "٠٥٠ ١٢٣ ٤٥٦٧",
      }),
    ).toEqual({
      details: { name: "Sara", phone: "+966501234567" },
      errors: {},
    });
  });

  it("flags missing required and invalid values; optional empty passes", () => {
    expect(
      checkVisitorDetails(fields, { email: "sara@", phone: "12" }),
    ).toEqual({
      details: {},
      errors: { name: "required", email: "invalid", phone: "invalid" },
    });
  });

  it("checks the email length after lowercasing (İ grows to two units)", () => {
    const domain = "@example.com";
    const local = "a".repeat(60);
    const labels = `${"b".repeat(60)}.`.repeat(3);
    const base = `${local}${domain.slice(0, 1)}${labels}`;
    const raw = `${base}${"c".repeat(254 - base.length - 4)}İ.sa`;
    expect(raw.length).toBe(254);
    expect(raw.toLowerCase().length).toBe(255);
    expect(normalizeVisitorEmail(raw)).toBeNull();
    expect(checkVisitorDetails([fields[1]!], { email: raw }).errors).toEqual({
      email: "invalid",
    });
  });
});
