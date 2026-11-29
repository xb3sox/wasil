import { describe, expect, it } from "vitest";

import {
  LEAD_STATUSES,
  leadLabel,
  leadPreview,
  leadStatusVariant,
  normalizeNotes,
  notesChanged,
} from "./state";

describe("lead status", () => {
  it("lists the statuses in funnel order", () => {
    expect(LEAD_STATUSES).toEqual([
      "new",
      "contacted",
      "qualified",
      "converted",
      "lost",
    ]);
  });

  it("maps every status to a badge variant", () => {
    expect(leadStatusVariant("new")).toBe("default");
    expect(leadStatusVariant("converted")).toBe("success");
    expect(leadStatusVariant("lost")).toBe("destructive");
    for (const status of LEAD_STATUSES) {
      expect(leadStatusVariant(status)).toBeTruthy();
    }
  });
});

describe("leadLabel", () => {
  const empty = { name: null, company: null, email: null, phone: null };

  it("falls back from name to company, email, phone and the default", () => {
    expect(leadLabel({ ...empty, name: " Sara " }, "Guest")).toBe("Sara");
    expect(leadLabel({ ...empty, company: "Acme" }, "Guest")).toBe("Acme");
    expect(leadLabel({ ...empty, email: "a@b.co" }, "Guest")).toBe("a@b.co");
    expect(leadLabel({ ...empty, phone: "+966500000000" }, "Guest")).toBe(
      "+966500000000",
    );
    expect(leadLabel(empty, "Guest")).toBe("Guest");
  });
});

describe("leadPreview", () => {
  it("prefers the interest, then the notes", () => {
    expect(leadPreview({ interest: "Teeth whitening", notes: "n" })).toBe(
      "Teeth whitening",
    );
    expect(leadPreview({ interest: null, notes: "Call after 5" })).toBe(
      "Call after 5",
    );
    expect(leadPreview({ interest: null, notes: null })).toBeNull();
  });

  it("collapses whitespace and truncates long text on a character boundary", () => {
    expect(leadPreview({ interest: "a\n\n b", notes: null })).toBe("a b");
    const long = "ع".repeat(200);
    const preview = leadPreview({ interest: long, notes: null });
    expect(Array.from(preview ?? "")).toHaveLength(91);
    expect(preview?.endsWith("…")).toBe(true);
  });
});

describe("notes dirty check", () => {
  it("treats whitespace-only and null notes as the same", () => {
    expect(normalizeNotes("  ")).toBeNull();
    expect(notesChanged("", null)).toBe(false);
    expect(notesChanged(" hi ", "hi")).toBe(false);
    expect(notesChanged("hi!", "hi")).toBe(true);
  });
});
