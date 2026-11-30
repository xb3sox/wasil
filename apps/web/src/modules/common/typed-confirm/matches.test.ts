import { describe, expect, it } from "vitest";

import { matchesConfirmation } from "./matches";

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

  it("never matches an empty phrase", () => {
    expect(matchesConfirmation("", "")).toBe(false);
    expect(matchesConfirmation("   ", " ")).toBe(false);
  });
});
