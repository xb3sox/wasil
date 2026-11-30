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

  it("repeats the end of each piece, from a word start, as a prefix only", () => {
    const pieces = splitOversized(
      "aaaa bbbb ccc. dd. eeee ffff gggg hhhh iiii",
      20,
      6,
    );
    expect(pieces).toEqual([
      "aaaa bbbb ccc. dd.",
      "dd. eeee ffff gggg",
      "gggg hhhh iiii",
    ]);
    for (const piece of pieces) expect(piece.length).toBeLessThanOrEqual(20);
    // A break inside the overlap is never cut again: "?" still ends a piece.
    expect(
      splitOversized("aaaa bbbbbbbb   dd. ? eeee ffff gggg hhhh", 20, 6),
    ).toContain("dd. ?");
    // No overlap rather than half a word.
    expect(splitOversized("abcdefghijklmnopqrstuvwxyz", 20, 6)).toEqual([
      "abcdefghijklmnopqrst",
      "uvwxyz",
    ]);
  });

  it("keeps normal chunks as before: overlap from the previous chunk, trimmed", () => {
    const chunks = chunkPages(
      [{ pageNumber: 1, text: "abcdefgh xyz\n\nend" }],
      {
        targetChars: 12,
        overlapChars: 4,
      },
    );
    expect(chunks.map((c) => c.content)).toEqual([
      "abcdefgh xyz",
      "xyz\n\nend",
    ]);
  });

  it("breaks after Arabic marks even without a following space", () => {
    expect(splitOversized("نعم؟هذا جواب طويل جدًا", 12)[0]).toBe("نعم؟");
  });

  it("uses the whole window when the piece carries no overlap", () => {
    expect(
      splitOversized("Aaaaa bbbbb ccccc. Next words here.", 20, 6),
    ).toEqual(["Aaaaa bbbbb ccccc.", "Next words here."]);
  });

  it("fits sentences by their length without trailing spaces", () => {
    expect(
      splitOversized("Hi. Hello world. Next sentence continues.", 16)[0],
    ).toBe("Hi. Hello world.");
    expect(
      splitOversized(
        `Hi. Hello world.${" ".repeat(25)}Next sentence continues.`,
        16,
      )[0],
    ).toBe("Hi. Hello world.");
  });

  it("keeps a closing quote with its sentence", () => {
    expect(
      splitOversized('He said "Go." Then another lengthy sentence.', 25)[0],
    ).toBe('He said "Go."');
  });

  it("never emits the overlap between paragraphs as a chunk of its own", () => {
    const chunks = chunkPages(
      [{ pageNumber: 1, text: "aaaa bbbb ccc. dd.\n\nabcdefghijklmnopqrstuv" }],
      { targetChars: 20, overlapChars: 6 },
    );
    expect(chunks.map((c) => c.content)).toEqual([
      "aaaa bbbb ccc. dd.",
      "dd.\n\nabcdefghijklmno",
      "pqrstuv",
    ]);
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

describe("splitting cost stays linear", () => {
  // Each cut reads a bounded window, so a megabyte of text, with or without
  // spaces, never stalls the ingestion thread (and its lease timers).
  it.each([
    ["no whitespace", "A".repeat(1_000_000), ""],
    [
      "normal sentences",
      "The clinic opens at nine and closes at five every day. "
        .repeat(18_200)
        .trim(),
      " ",
    ],
  ])(
    "splits 1,000,000 chars of %s quickly and loses no text",
    (_, text, joiner) => {
      expect(text.length).toBeGreaterThanOrEqual(1_000_000);
      const startedAt = performance.now();
      const pieces = splitOversized(text, TARGET);
      expect(performance.now() - startedAt).toBeLessThan(2_000);
      for (const piece of pieces) {
        expect(piece.length).toBeLessThanOrEqual(TARGET);
      }
      expect(pieces.join(joiner)).toBe(text);

      const chunkStart = performance.now();
      const chunks = chunkPages([{ pageNumber: 1, text }]);
      expect(performance.now() - chunkStart).toBeLessThan(2_000);
      for (const chunk of chunks) {
        expect(chunk.content.length).toBeLessThanOrEqual(TARGET);
      }
    },
  );
});
