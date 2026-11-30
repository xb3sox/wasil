import { describe, expect, it } from "vitest";

import { chunkPages, splitOversized } from "../modules/knowledge/chunker";

const TARGET = 1800;

describe("chunkPages oversized buffers", () => {
  it("splits a 30k-char single paragraph followed by more text under the target", () => {
    const sentence = "The clinic opens at nine and closes at five every day. ";
    const huge = sentence.repeat(Math.ceil(30_000 / sentence.length)).trim();
    expect(huge.length).toBeGreaterThanOrEqual(30_000);

    const chunks = chunkPages([
      { pageNumber: 1, text: `${huge}\n\nA short closing paragraph.` },
    ]);

    expect(chunks.length).toBeGreaterThan(15);
    for (const chunk of chunks) {
      expect(chunk.content.length).toBeLessThanOrEqual(TARGET);
      expect(chunk.tokenCount).toBeLessThanOrEqual(Math.ceil(TARGET / 4));
    }
    // Every split lands on a sentence end, never mid-sentence.
    for (const chunk of chunks.slice(0, -1)) {
      expect(chunk.content.endsWith(".")).toBe(true);
    }
    expect(chunks.map((c) => c.chunkIndex)).toEqual(chunks.map((_, i) => i));
    expect(chunks.at(-1)?.content).toContain("A short closing paragraph.");
  });

  it("splits Arabic text at Arabic sentence and clause punctuation", () => {
    const arabic =
      "نفتح العيادة من الأحد إلى الخميس، ونستقبل الحجوزات عبر الواتساب؛ هل تريد موعدًا؟ ";
    const huge = arabic.repeat(Math.ceil(30_000 / arabic.length)).trim();
    const chunks = chunkPages([
      { pageNumber: 1, text: `${huge}\n\nشكرًا لكم.` },
    ]);
    for (const chunk of chunks) {
      expect(chunk.content.length).toBeLessThanOrEqual(TARGET);
    }
    for (const chunk of chunks.slice(0, -1)) {
      expect(chunk.content.endsWith("؟")).toBe(true);
    }
  });

  it("keeps the context prefix and paragraph chunking for normal text", () => {
    const chunks = chunkPages(
      [{ pageNumber: 2, text: "Opening hours\n\nWe open at nine." }],
      { contextPrefix: "Clinic FAQ" },
    );
    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.content).toBe(
      "Clinic FAQ\n\nOpening hours\n\nWe open at nine.",
    );
    expect(chunks[0]?.pageNumber).toBe(2);
  });
});

describe("splitOversized", () => {
  it("falls back to clause breaks, then spaces, then a hard cut", () => {
    expect(splitOversized("aaaa، bbbb، cccc", 11)).toEqual([
      "aaaa، bbbb،",
      "cccc",
    ]);
    expect(splitOversized("aaaa bbbb cccc", 10)).toEqual(["aaaa bbbb", "cccc"]);
    expect(splitOversized("x".repeat(25), 10)).toEqual([
      "x".repeat(10),
      "x".repeat(10),
      "x".repeat(5),
    ]);
  });

  it("prefers a sentence end anywhere in the window", () => {
    expect(
      splitOversized("Done. This sentence continues past the limit.", 20),
    ).toEqual(["Done.", "This sentence", "continues past the", "limit."]);
  });

  it("overlaps consecutive pieces only from a word start", () => {
    const pieces = splitOversized("one two three. four five six. seven", 16, 6);
    // "three." has no word start inside the 6-char window: no overlap.
    expect(pieces).toEqual(["one two three.", "four five six.", "six. seven"]);
    // The overlap is never cut off again as a piece of its own.
    expect(
      splitOversized("aaaa bbbb ccc. dd. eeee ffff gggg hhhh iiii", 20, 6),
    ).toEqual(["aaaa bbbb ccc. dd.", "dd. eeee ffff gggg", "gggg hhhh iiii"]);
    for (const piece of pieces) expect(piece.length).toBeLessThanOrEqual(16);
  });

  it("terminates on a zero or tiny target", () => {
    expect(splitOversized("abc", 0)).toEqual(["a", "b", "c"]);
    expect(
      chunkPages([{ pageNumber: 1, text: "ab cd" }], { targetChars: 0 }),
    ).toHaveLength(4);
  });

  it("does not split a decimal number or a surrogate pair", () => {
    expect(splitOversized("Price 3.50 SAR today now", 12)).toEqual([
      "Price 3.50",
      "SAR today",
      "now",
    ]);
    expect(splitOversized("😀".repeat(5), 5)).toEqual(["😀😀", "😀😀", "😀"]);
  });
});
