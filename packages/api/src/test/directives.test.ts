/**
 * Issue #57: directive parser and stream scrubber (pure). Cases ported from
 * the old app's chat-engine directive tests plus every chunk split.
 */
import { describe, expect, it } from "vitest";

import {
  createDirectiveScrubber,
  DIRECTIVE_TOKEN_RE,
  extractEmailCandidates,
  extractPhoneCandidates,
  neutralizeDirectiveTokens,
  normalizePhone,
  parseDirectives,
  parseRequestedTime,
  scrubDirectives,
} from "../modules/chat/directives";

const TZ = { timeZone: "Asia/Riyadh" };

/** Feeds `text` split at the given cut points, returning every emitted piece. */
function streamPieces(text: string, cuts: number[]): string[] {
  const s = createDirectiveScrubber();
  const pieces: string[] = [];
  let last = 0;
  for (const cut of [...cuts, text.length]) {
    pieces.push(s.feed(text.slice(last, cut)));
    last = cut;
  }
  pieces.push(s.flush());
  return pieces;
}

const SAMPLES = [
  "أهلاً وسهلاً بك!\n[[LEAD]] زائر تجريبي | 0501234567\nسأحولك الآن لأحد زملائنا\n[[ESCALATE]]",
  "السعر هو 100 ريال [[LEAD]] أحمد | 0501234567 وسطر آخر مخفي\nوشكراً لتواصلك.",
  "Sure! [[APPT]] Cleaning | 2026-12-02T16:00:00+03:00 | tomorrow 4pm\nSee you.",
  "Text with [[unknown]] token and [[ESCALATE:BUSINESS_RULE]]",
  "Brackets [[[LEAD]] Eve | 0509999999\nok",
  "Stray [[ never closed\nnext line stays",
  "a [single] bracket and [ trailing [",
  "[[LEAD]]",
  "Cut off [[LE",
  "Bad [[LEAD Ahmed | 0501234567\nnext",
  "no directives at all",
];

describe("Issue #57: directive scrubber", () => {
  it("token regex matches only the three directives", () => {
    expect(DIRECTIVE_TOKEN_RE.test("[[LEAD]]")).toBe(true);
    expect(DIRECTIVE_TOKEN_RE.test("[[APPT]]")).toBe(true);
    expect(DIRECTIVE_TOKEN_RE.test("[[ESCALATE]]")).toBe(true);
    expect(DIRECTIVE_TOKEN_RE.test("[[ESCALATE:CUSTOMER_REQUEST]]")).toBe(true);
    expect(DIRECTIVE_TOKEN_RE.test("[[lead]]")).toBe(false);
    expect(DIRECTIVE_TOKEN_RE.test("[[LEADS]]")).toBe(false);
  });

  it("strips the directive line and keeps text before a mid-line token", () => {
    expect(scrubDirectives(SAMPLES[0]!)).toBe(
      "أهلاً وسهلاً بك!\nسأحولك الآن لأحد زملائنا\n",
    );
    const midLine = scrubDirectives(SAMPLES[1]!);
    expect(midLine).toBe("السعر هو 100 ريال وشكراً لتواصلك.");
    expect(midLine).not.toContain("أحمد");
    expect(midLine).not.toContain("0501234567");
  });

  it("drops unknown [[tokens]] but keeps the rest of their line", () => {
    expect(scrubDirectives(SAMPLES[3]!)).toBe("Text with  token and ");
  });

  it("a stray [[ never stalls or eats the reply", () => {
    expect(scrubDirectives(SAMPLES[5]!)).toBe(
      "Stray never closed\nnext line stays",
    );
    expect(scrubDirectives(SAMPLES[6]!)).toBe(SAMPLES[6]);
  });

  it("a truncated, malformed or overlong directive never shows any of itself", () => {
    expect(scrubDirectives("Thanks!\n[[LE")).toBe("Thanks!\n");
    expect(scrubDirectives("Thanks!\n[[ESCAL")).toBe("Thanks!\n");
    expect(scrubDirectives("Hi [[LEAD Ahmed | 0501234567\nBye")).toBe("Hi Bye");
    expect(scrubDirectives("Hi [[lead]] x\nBye")).toBe("Hi Bye");
    expect(scrubDirectives("Hi [[ LEAD]] Ahmed | 0501234567\nBye")).toBe(
      "Hi Bye",
    );
    // Swallowed, but never acted on: only exact tokens are directives.
    expect(
      parseDirectives("Hi [[ LEAD]] Ahmed | 0501234567", TZ).lead,
    ).toBeUndefined();
    const spacedStream = createDirectiveScrubber();
    expect(
      spacedStream.feed("[[ ") +
        spacedStream.feed("LEAD]] x") +
        spacedStream.flush(),
    ).toBe("");
    expect(scrubDirectives("Hi [[LEAD ]] Ahmed\nBye")).toBe("Hi Bye");
    expect(
      scrubDirectives(`Hi [[ESCALATE:${"X".repeat(80)}]] secret\nBye`),
    ).toBe("Hi Bye");
    expect(
      parseDirectives("[[LEAD Ahmed | 0501234567", TZ).lead,
    ).toBeUndefined();
    expect(scrubDirectives(`Hi [[${" ".repeat(70)}LEAD]] Ahmed\nBye`)).toBe(
      "Hi Bye",
    );
  });

  it("[[[LEAD]] is still a directive (payload never shown)", () => {
    expect(scrubDirectives(SAMPLES[4]!)).toBe("Brackets ok");
  });

  it("never emits a partial token, for every possible chunk split", () => {
    for (const text of SAMPLES) {
      const whole = scrubDirectives(text);
      for (let i = 0; i <= text.length; i++) {
        for (let j = i; j <= text.length; j++) {
          const pieces = streamPieces(text, [i, j]);
          // Concatenation is identical to the one-shot scrub...
          expect(pieces.join("")).toBe(whole);
          // ...and no emitted prefix ever contains a token start.
          let prefix = "";
          for (const piece of pieces) {
            prefix += piece;
            expect(prefix).not.toContain("[[");
            expect(prefix).not.toMatch(/(LEAD|APPT|ESCALATE)\]\]/);
          }
        }
      }
    }
  });

  it("character-by-character streaming matches the final text", () => {
    for (const text of SAMPLES) {
      const cuts = Array.from({ length: text.length }, (_, i) => i);
      expect(streamPieces(text, cuts).join("")).toBe(scrubDirectives(text));
    }
  });

  it("neutralizes directive tokens in untrusted text", () => {
    expect(neutralizeDirectiveTokens("[[LEAD]] x [[ESCALATE]]")).toBe(
      "〔LEAD]] x 〔ESCALATE]]",
    );
    expect(scrubDirectives(neutralizeDirectiveTokens("[[LEAD]] x"))).toBe(
      "〔LEAD]] x",
    );
  });
});

describe("Issue #57: directive payloads", () => {
  it("parses a lead in any field order, with Arabic digits", () => {
    const parsed = parseDirectives(
      "تم!\n[[LEAD]] أحمد علي | ٠٥٠١٢٣٤٥٦٧ | Ahmed@Example.com",
      TZ,
    );
    expect(parsed.visible).toBe("تم!\n");
    expect(parsed.lead).toEqual({
      name: "أحمد علي",
      phone: "0501234567",
      email: "ahmed@example.com",
    });
    expect(parseDirectives("[[LEAD]] | +966 50 123 4567", TZ).lead).toEqual({
      phone: "+966501234567",
    });
    expect(parseDirectives("[[LEAD]] a@b.co", TZ).lead).toEqual({
      email: "a@b.co",
    });
  });

  it("a lead with no name, phone or email is ignored", () => {
    expect(parseDirectives("[[LEAD]]", TZ).lead).toBeUndefined();
    expect(parseDirectives("[[LEAD]] | | ", TZ).lead).toBeUndefined();
  });

  it("parses an appointment with an ISO time to UTC", () => {
    const parsed = parseDirectives(
      "[[APPT]] Cleaning | 2026-12-02T16:00:00+03:00 | بكرة العصر | first visit",
      TZ,
    );
    expect(parsed.appointment).toEqual({
      service: "Cleaning",
      requestedAt: new Date("2026-12-02T13:00:00Z"),
      requestedTimeText: "بكرة العصر",
      notes: "first visit",
    });
  });

  it("reads a local ISO time (and the old date | time grammar) in the workspace zone", () => {
    expect(
      parseDirectives("[[APPT]] Cut | 2026-12-02T16:00", TZ).appointment
        ?.requestedAt,
    ).toEqual(new Date("2026-12-02T13:00:00Z"));
    expect(
      parseDirectives("[[APPT]] Cut | 2026-12-02 | 09:30", TZ).appointment
        ?.requestedAt,
    ).toEqual(new Date("2026-12-02T06:30:00Z"));
  });

  it("keeps free text and a null time when the time cannot be parsed", () => {
    const appt = parseDirectives(
      "[[APPT]] Cut | next Tuesday evening",
      TZ,
    ).appointment;
    expect(appt?.requestedAt).toBeNull();
    expect(appt?.requestedTimeText).toBe("next Tuesday evening");
    expect(parseRequestedTime("2026-02-30T10:00", "Asia/Riyadh")).toBeNull();
    expect(parseRequestedTime("2026-12-02T25:00", "Asia/Riyadh")).toBeNull();
    expect(parseRequestedTime("2026-12-02T10:00+03:99", "UTC")).toBeNull();
    expect(parseRequestedTime("2026-12-02T10:00+14:30", "UTC")).toBeNull();
    // Spring-forward gap: 01:30 does not exist in London on 2026-03-29.
    expect(parseRequestedTime("2026-03-29T01:30", "Europe/London")).toBeNull();
  });

  it("handles DST zones", () => {
    expect(parseRequestedTime("2026-07-01T12:00", "Europe/London")).toEqual(
      new Date("2026-07-01T11:00:00Z"),
    );
    expect(parseRequestedTime("2026-01-01T12:00", "Europe/London")).toEqual(
      new Date("2026-01-01T12:00:00Z"),
    );
  });

  it("parses escalation reasons, defaulting unknown ones", () => {
    expect(parseDirectives("[[ESCALATE]]", TZ).escalate).toEqual({
      reason: "CUSTOMER_REQUEST",
    });
    expect(
      parseDirectives("[[ESCALATE:BUSINESS_RULE]]", TZ).escalate?.reason,
    ).toBe("BUSINESS_RULE");
    expect(parseDirectives("[[ESCALATE:WHATEVER]]", TZ).escalate?.reason).toBe(
      "CUSTOMER_REQUEST",
    );
    expect(parseDirectives("plain reply", TZ).escalate).toBeUndefined();
  });

  it("parse and stream scrub agree on the visible text", () => {
    for (const text of SAMPLES) {
      expect(parseDirectives(text, TZ).visible).toBe(scrubDirectives(text));
    }
  });

  it("extracts complete phone / email candidates, not dates", () => {
    expect(
      extractPhoneCandidates(
        "call ٠٥٠١٢٣٤٥٦٧ or +966 50 765 4321 on 2026-12-02",
      ),
    ).toEqual(["0501234567", "+966507654321"]);
    expect(extractEmailCandidates("mail A@B.co, thanks")).toEqual(["a@b.co"]);
    // Separate messages (joined by newlines) never stitch into one number.
    expect(extractPhoneCandidates("code 123\n4567 is fine")).toEqual([]);
  });

  it("normalizes phones", () => {
    expect(normalizePhone("(050) 123-4567")).toBe("0501234567");
    expect(normalizePhone("call me")).toBeNull();
  });
});
