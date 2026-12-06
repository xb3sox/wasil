import { describe, expect, it } from "vitest";

import { confirmationPhrase, matchesConfirmation } from "./matches";

describe("confirmationPhrase", () => {
  it("keeps a typeable phrase", () => {
    expect(confirmationPhrase("Acme", "confirm")).toBe("Acme");
  });

  it("falls back when the phrase is blank", () => {
    expect(confirmationPhrase("   ", "confirm")).toBe("confirm");
    expect(confirmationPhrase("", "confirm")).toBe("confirm");
  });
});

describe("matchesConfirmation", () => {
  it("accepts the exact phrase", () => {
    expect(matchesConfirmation("Acme Clinic", "Acme Clinic")).toBe(true);
  });

  it("ignores surrounding and repeated whitespace", () => {
    expect(matchesConfirmation("  Acme   Clinic ", "Acme Clinic")).toBe(true);
  });

  it("is case sensitive", () => {
    expect(matchesConfirmation("acme clinic", "Acme Clinic")).toBe(false);
  });

  it("rejects a partial phrase", () => {
    expect(matchesConfirmation("Acme", "Acme Clinic")).toBe(false);
  });

  it("matches Arabic text in either Unicode form", () => {
    // آ as one code point (U+0622) and as ا + madda (U+0627 U+0653).
    expect(matchesConfirmation("عيادة آفاق", "عيادة آفاق")).toBe(true);
  });

  it("matches a phone number typed in Arabic-Indic digits", () => {
    expect(matchesConfirmation("٩٦٦٥٠١٢٣٤٥٦٧", "+966 50 123 4567")).toBe(true);
  });

  it("matches a phone number typed in Persian digits", () => {
    expect(matchesConfirmation("۹۶۶۵۰۱۲۳۴۵۶۷", "+966 50 123 4567")).toBe(true);
  });

  it("ignores phone punctuation either way", () => {
    expect(matchesConfirmation("15551234567", "+1 555-123-4567")).toBe(true);
    expect(matchesConfirmation("+1 (555) 123-4567", "15551234567")).toBe(true);
  });

  it("rejects a different or partial phone number", () => {
    expect(matchesConfirmation("96650123456", "+966 50 123 4567")).toBe(false);
    expect(matchesConfirmation("", "+966 50 123 4567")).toBe(false);
  });

  it("never matches an empty phrase", () => {
    expect(matchesConfirmation("", "")).toBe(false);
    expect(matchesConfirmation("   ", " ")).toBe(false);
  });
});
