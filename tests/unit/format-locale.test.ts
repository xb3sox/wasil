import { describe, expect, it } from "vitest";
import { dateLocale, fmtDate, gregorianLocale } from "@/lib/format";

/**
 * ISSUE-119 pin — Gregorian vs Hijri calendar resolution for AR full dates.
 *
 * A bare `ar-SA` locale tag resolves its DEFAULT calendar to
 * islamic-umalqura, so any year+month+day formatting under it renders a
 * Hijri date (e.g. "26 جمادى الآخرة 1447هـ"). The billing renewal date
 * shipped that way (ISSUE-118 follow-up) because it used dateLocale().
 * Full dates must go through gregorianLocale() / fmtDate / fmtDateTime /
 * fmtDayLabel — this pins the contract so it cannot silently regress.
 */

// Fixed instant: 2025-12-26T12:00:00Z (stable across CI timezones).
const DEC_26_2025 = new Date("2025-12-26T12:00:00Z");

describe("gregorianLocale (ISSUE-119)", () => {
  it("pins ca-gregory for Arabic and en-GB for English", () => {
    expect(gregorianLocale("ar")).toBe("ar-SA-u-ca-gregory-nu-latn");
    expect(gregorianLocale("en")).toBe("en-GB");
  });

  it("renders full AR dates in the Gregorian calendar (no Hijri era marker)", () => {
    const full = new Intl.DateTimeFormat(gregorianLocale("ar"), {
      timeZone: "Asia/Riyadh",
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(DEC_26_2025);
    // Gregorian year must appear with Latin digits (numerals standard).
    expect(full).toContain("2025");
    // The Hijri era marker (هـ) proves islamic-umalqura resolution — absent here.
    expect(full).not.toContain("هـ");
    expect(full).toContain("ديسمبر");
  });

  it("documents WHY dateLocale() must not format full dates (calendar is env-dependent)", () => {
    // The exact shape that shipped Hijri: bare tag, no ca-gregory. Its
    // resolved calendar is ICU-build-dependent — Bun (JavaScriptCore) and
    // Chromium resolve ar-SA → islamic-umalqura (Hijri, the browser bug this
    // issue fixes), while this vitest run's Node resolves → gregory. So the
    // only safe contract is structural, not output-based:
    expect(dateLocale("ar")).toBe("ar-SA-u-nu-latn");
    expect(dateLocale("ar")).not.toContain("ca-gregory");
    // ...versus the explicit pin that holds in EVERY runtime:
    const cal = new Intl.DateTimeFormat(gregorianLocale("ar"), {
      year: "numeric",
    }).resolvedOptions().calendar;
    expect(cal).toBe("gregory");
  });

  it("fmtDate keeps Latin digits + Gregorian calendar for AR", () => {
    const s = fmtDate(DEC_26_2025, "ar");
    expect(s).toContain("2025");
    expect(s).not.toContain("هـ");
    expect(s).not.toMatch(/[٠-٩]/);
  });
});
