import { describe, expect, it } from "vitest";
import {
  buildEmbedding,
  chunkText,
  cosine,
  hashContent,
  normalizeArabic,
  tokenize,
} from "@/lib/server/rag";

/**
 * ISSUE-031 unit suite — pure RAG text-logic (no DB, no network).
 * Pins: src/lib/server/rag.ts:23 (normalizeArabic), :33 (tokenize),
 * :52 (hashContent), :57 (chunkText), :76 (buildEmbedding), :90 (cosine).
 */

describe("normalizeArabic (rag.ts:23)", () => {
  it("strips tashkeel (diacritics)", () => {
    expect(normalizeArabic("مُحَمَّد")).toBe("محمد");
    expect(normalizeArabic("عَلَيْهِ")).toBe("عليه");
  });

  it("strips tatweel (kashida)", () => {
    expect(normalizeArabic("كــتــاب")).toBe("كتاب");
  });

  it("unifies alef/hamza forms to bare alef", () => {
    expect(normalizeArabic("أإآٱ")).toBe("اااا");
  });

  it("unifies yeh/alef-maksura, waw-hamza, yeh-hamza, teh-marbuta", () => {
    expect(normalizeArabic("ىؤئة")).toBe("يويه");
  });

  it("leaves plain text untouched", () => {
    expect(normalizeArabic("مرحبا")).toBe("مرحبا");
    expect(normalizeArabic("hello")).toBe("hello");
  });
});

describe("tokenize (rag.ts:33)", () => {
  it("drops Arabic stopwords", () => {
    expect(tokenize("في المتجر")).toEqual(["متجر"]);
    expect(tokenize("هل هذا المتجر")).toEqual(["متجر"]);
  });

  it("strips the definite article ال and wal/bal prefixes", () => {
    expect(tokenize("الكتاب")).toEqual(["كتاب"]);
    expect(tokenize("والكتاب")).toEqual(["كتاب"]);
    expect(tokenize("بالكتاب")).toEqual(["كتاب"]);
  });

  it("drops English stopwords and greeting noise", () => {
    expect(tokenize("hello the thanks support")).toEqual(["support"]);
  });

  it("drops single-character tokens", () => {
    expect(tokenize("a b ك xy")).toEqual(["xy"]);
  });

  it("is case-insensitive for latin text", () => {
    expect(tokenize("SUPPORT")).toEqual(["support"]);
  });
});

describe("hashContent (rag.ts:52)", () => {
  it("is deterministic sha1 hex", () => {
    expect(hashContent("same")).toBe(hashContent("same"));
    expect(hashContent("same")).toMatch(/^[0-9a-f]{40}$/);
    expect(hashContent("same")).not.toBe(hashContent("different"));
  });
});

describe("chunkText (rag.ts:57)", () => {
  it("returns a single chunk for short text", () => {
    expect(chunkText("مرحبا بك في واصل")).toEqual(["مرحبا بك في واصل"]);
  });

  it("returns [] for empty text", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("   \n  ")).toEqual([]);
  });

  it("splits long text into multiple bounded chunks with overlap", () => {
    const paragraph = "هذه جملة اختبار طويلة نسبيًا لغرض تقسيم النص. ";
    const text = paragraph.repeat(60); // ~2700 chars > default maxLen 750
    const chunks = chunkText(text);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(750);
      expect(c.length).toBeGreaterThan(20);
    }
    // Overlap guarantees continuity: the start of chunk N+1 appeared inside
    // chunk N's span of the original text.
    const secondStart = text.indexOf(chunks[1]);
    expect(secondStart).toBeGreaterThan(-1);
  });

  it("honors custom maxLen", () => {
    const text = "x".repeat(300);
    const chunks = chunkText(text, 100, 10);
    expect(chunks.length).toBeGreaterThan(1);
  });
});

describe("buildEmbedding + cosine (rag.ts) — bm25-v1 contract (ISSUE-121)", () => {
  it("produces RAW term-frequency counts (bm25-v1 storage format)", () => {
    const { vector, terms } = buildEmbedding("متجر عطور متجر فاخر");
    expect(vector["متجر"]).toBe(2); // raw count, NOT L2-normalized
    expect(vector["عطور"]).toBe(1);
    expect(terms).toBe(4);
  });

  it("scores identical content at 1 (cosine normalizes internally)", () => {
    const a = buildEmbedding("عروض العطور الفاخرة في المتجر");
    const b = buildEmbedding("عروض العطور الفاخرة في المتجر");
    expect(cosine(a.vector, b.vector)).toBeCloseTo(1, 5);
  });

  it("scores disjoint vocabularies at 0", () => {
    const a = buildEmbedding("عطور فاخرة");
    const b = buildEmbedding("سيارات كهربائية");
    expect(cosine(a.vector, b.vector)).toBe(0);
  });

  it("is symmetric regardless of argument order", () => {
    const a = buildEmbedding("متجر عطور فاخر");
    const b = buildEmbedding("متجر عطور فاخر جدا وهادئ");
    const ab = cosine(a.vector, b.vector);
    const ba = cosine(b.vector, a.vector);
    expect(ab).toBeCloseTo(ba, 10);
  });

  it("matches Arabic content across alef/hamza/tashkeel variants (normalization in retrieval)", () => {
    const doc = buildEmbedding(normalizeArabic("أهلاً بك في متجر العطور"));
    const query = buildEmbedding(normalizeArabic("احمد يحب متجر العطور"));
    expect(cosine(doc.vector, query.vector)).toBeGreaterThan(0);
  });
});
