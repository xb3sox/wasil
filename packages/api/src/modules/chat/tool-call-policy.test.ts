import { describe, expect, it } from "vitest";

import {
  argumentIdentifiers,
  checkToolCallProvenance,
  createTurnTaint,
} from "./tool-call-policy";

describe("argumentIdentifiers", () => {
  it("collects numbers, codes, emails and domains from argument values", () => {
    expect(
      argumentIdentifiers({
        id: 42,
        note: "write to ops@evil.example or https://evil.example/x?q=1",
        flag: true,
        nested: { phone: "+966501234567", ref: "X7K9P2" },
      }).sort(),
    ).toEqual(
      [
        "42",
        "ops@evil.example",
        "evil.example",
        "966501234567",
        "x7k9p2",
      ].sort(),
    );
  });

  it("folds Arabic-Indic and Persian digits and ignores single digits", () => {
    expect(argumentIdentifiers({ q: "خصم ١٠٠٪ لعدد 2" })).toEqual(["100"]);
    expect(argumentIdentifiers({ id: "۱۲۳۴۵" })).toEqual(["12345"]);
  });

  it("reads a percent-encoded value decoded too", () => {
    expect(
      argumentIdentifiers({ u: "https%3A%2F%2Fevil%2Eexample" }),
    ).toContain("evil.example");
  });

  it("stays fast on long hostile values", () => {
    const started = performance.now();
    argumentIdentifiers({ a: "a".repeat(40_000), b: "1.".repeat(20_000) });
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe("checkToolCallProvenance (#630)", () => {
  const trustedText = "Where is my order 12345? Email me at me@shop.example";

  it("allows any call before untrusted content reached the turn", () => {
    expect(
      checkToolCallProvenance({
        tainted: false,
        trustedText: "",
        args: { id: 42 },
      }),
    ).toEqual({ allowed: true });
  });

  it("allows a call whose identifiers all come from the visitor", () => {
    expect(
      checkToolCallProvenance({
        tainted: true,
        trustedText,
        args: { orderId: "12345", email: "me@shop.example", note: "late" },
      }),
    ).toEqual({ allowed: true });
  });

  it("matches a number or code the visitor wrote with separators", () => {
    expect(
      checkToolCallProvenance({
        tainted: true,
        trustedText: "call me on 050-123 4567 about order A-4242",
        args: { phone: "0501234567", order: "A4242" },
      }),
    ).toEqual({ allowed: true });
  });

  it("matches whole identifiers, never part of one", () => {
    expect(
      checkToolCallProvenance({
        tainted: true,
        trustedText: "my number is 0551234567",
        args: { id: 1234 },
      }),
    ).toEqual({ allowed: false, ungrounded: ["1234"] });
  });

  it("blocks a call carrying an identifier only untrusted content gave", () => {
    expect(
      checkToolCallProvenance({
        tainted: true,
        trustedText,
        args: { contactId: 42 },
      }),
    ).toEqual({ allowed: false, ungrounded: ["42"] });
    expect(
      checkToolCallProvenance({
        tainted: true,
        trustedText,
        args: { to: "ops@evil.example" },
      }),
    ).toMatchObject({ allowed: false });
  });
});

describe("createTurnTaint", () => {
  it("starts from what the prompt holds and stays tainted once marked", () => {
    const taint = createTurnTaint(false);
    expect(taint.isTainted()).toBe(false);
    taint.mark();
    expect(taint.isTainted()).toBe(true);
    expect(createTurnTaint(true).isTainted()).toBe(true);
  });
});
