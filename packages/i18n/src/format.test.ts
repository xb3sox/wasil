import { describe, expect, it } from "vitest";

import {
  dateLocale,
  formatDate,
  gregorianLocale,
  numberLocale,
} from "./format";

/**
 * Gregorian vs Hijri calendar resolution for Arabic dates, ported from the
 * legacy app (`tests/unit/format-locale.test.ts`, issue #78).
 *
 * A bare `ar-SA` tag resolves its default calendar to islamic-umalqura, so a
 * year+month+day format under it renders a Hijri date. Full dates must go
 * through `gregorianLocale()` / `formatDate`; this pins that contract.
 */

// Fixed instant: 2025-12-26T12:00:00Z (stable across CI time zones).
const DEC_26_2025 = new Date("2025-12-26T12:00:00Z");

describe("locale tags", () => {
  it("pins ca-gregory + Latin digits for Arabic and en-GB for English", () => {
    expect(gregorianLocale("ar")).toBe("ar-SA-u-ca-gregory-nu-latn");
    expect(gregorianLocale("en")).toBe("en-GB");
  });

  it("uses Latin digits for Arabic numbers", () => {
    expect(numberLocale("ar")).toBe("ar-SA-u-nu-latn");
    expect(new Intl.NumberFormat(numberLocale("ar")).format(1234)).not.toMatch(
      /[٠-٩]/,
    );
  });

  it("renders full AR dates in the Gregorian calendar (no Hijri era marker)", () => {
    const full = new Intl.DateTimeFormat(gregorianLocale("ar"), {
      timeZone: "Asia/Riyadh",
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(DEC_26_2025);
    expect(full).toContain("2025");
    expect(full).not.toContain("هـ");
    expect(full).toContain("ديسمبر");
  });

  it("documents why dateLocale() must not format full dates", () => {
    // Its resolved calendar is ICU-build dependent (Chromium resolves ar-SA to
    // islamic-umalqura), so the safe contract is structural:
    expect(dateLocale("ar")).toBe("ar-SA-u-nu-latn");
    expect(dateLocale("ar")).not.toContain("ca-gregory");
    // ...versus the explicit pin that holds in every runtime:
    const calendar = new Intl.DateTimeFormat(gregorianLocale("ar"), {
      year: "numeric",
    }).resolvedOptions().calendar;
    expect(calendar).toBe("gregory");
  });
});

describe("formatDate", () => {
  it("keeps Latin digits + the Gregorian calendar for AR", () => {
    const s = formatDate(DEC_26_2025, "ar");
    expect(s).toContain("2025");
    expect(s).not.toContain("هـ");
    expect(s).not.toMatch(/[٠-٩]/);
  });

  it("formats in Asia/Riyadh and accepts ISO strings", () => {
    // 21:30 UTC on 31 Dec is already 1 Jan in Riyadh (UTC+3).
    expect(formatDate("2025-12-31T21:30:00Z", "en")).toBe("1 Jan 2026");
  });
});
