import { describe, expect, it } from "vitest";
import {
  GAP_SCAN_CAP,
  GAP_TOP_N,
  groupGapRows,
  normalizeGapKey,
  type GapSignalRow,
} from "@/lib/server/knowledge-gaps";

/**
 * ISSUE-125 — unit pins for the knowledge-gap mining primitives (pure, no DB):
 * the grouping key shares retrieval's Arabic-normalization law (D36), so
 * orthographic variants of one question merge; grouping ranks by count with
 * the most-recent variant as the display row.
 */

const T = (ms: number) => new Date(1_700_000_000_000 + ms);
const row = (over: Partial<GapSignalRow> & { question: string }): GapSignalRow => ({
  at: T(0),
  conversationId: "conv-1",
  escalated: false,
  ...over,
});

describe("ISSUE-125 normalizeGapKey — one normalization law with retrieval", () => {
  it("folds hamza seats, ta-marbuta, tashkeel, tatweel, punctuation and case", () => {
    const a = normalizeGapKey("هل عندكم بطاقات هدايا إلكترونية؟");
    const b = normalizeGapKey("هل عندكم بطاقات هدآيا الكترونيه؟"); // آ variant + ة→ه ending
    const c = normalizeGapKey("هل عندكم بطاقات هدايا إلكترونية"); // no question mark
    expect(a).toBeTruthy();
    expect(a).toBe(b);
    expect(a).toBe(c);
  });

  it("folds English case + punctuation", () => {
    expect(normalizeGapKey("What is COD??")).toBe(normalizeGapKey("what is cod"));
  });

  it("strips tashkeel and tatweel", () => {
    expect(normalizeGapKey("مَتـى التوصيل؟")).toBe(normalizeGapKey("متى التوصيل"));
  });

  it("caps the key at 160 chars (pathological input can't blow up the key space)", () => {
    expect(normalizeGapKey("س".repeat(500)).length).toBe(160);
  });

  it("returns empty for punctuation-only questions (groups nothing)", () => {
    expect(normalizeGapKey("؟!؟ .,,")).toBe("");
  });
});

describe("ISSUE-125 groupGapRows — pure grouping", () => {
  it("merges orthographic variants: count, escalated/ungrounded split, most-recent display row", () => {
    const items = groupGapRows([
      row({ question: "هل عندكم بطاقات هدايا إلكترونية؟", at: T(0), conversationId: "c-old" }),
      row({ question: "هل عندكم بطاقات هدآيا الكترونيه؟", at: T(5_000), conversationId: "c-mid", escalated: true }),
      row({ question: "هل عندكم بطاقات هدايا إلكترونية", at: T(9_000), conversationId: "c-new" }),
    ]);
    expect(items).toHaveLength(1);
    const g = items[0];
    expect(g.count).toBe(3);
    expect(g.escalated).toBe(1);
    expect(g.ungrounded).toBe(2);
    // Display question + deep-link conversation = the MOST RECENT variant.
    expect(g.question).toBe("هل عندكم بطاقات هدايا إلكترونية");
    expect(g.conversationId).toBe("c-new");
    expect(g.lastAskedAt).toBe(T(9_000).toISOString());
  });

  it("ranks by count desc, recency desc on ties", () => {
    const items = groupGapRows([
      row({ question: "سؤال نادر", at: T(9_000) }),
      row({ question: "سؤال متكرر", at: T(1_000) }),
      row({ question: "سؤال متكرر", at: T(2_000) }),
      row({ question: "سؤال متأخر", at: T(8_000) }),
      row({ question: "سؤال متأخر", at: T(5_000) }),
    ]);
    expect(items.map((i) => i.count)).toEqual([2, 2, 1]);
    // Tie between "متكرر" (last 2s) and "متأخر" (last 8s) → recency wins.
    expect(items[0].question).toBe("سؤال متأخر");
    expect(items[1].question).toBe("سؤال متكرر");
  });

  it("caps the ranked list at GAP_TOP_N", () => {
    const rows: GapSignalRow[] = Array.from({ length: GAP_TOP_N + 5 }, (_, i) =>
      row({ question: `سؤال رقم ${i}`, at: T(i) }),
    );
    expect(groupGapRows(rows)).toHaveLength(GAP_TOP_N);
  });

  it("drops null questions (greeting-like rows) and empty keys", () => {
    const items = groupGapRows([
      row({ question: "؟؟!", at: T(1) }), // punctuation-only → empty key
      { at: T(2), conversationId: "c", question: null, escalated: false },
      row({ question: "سؤال صحيح", at: T(3) }),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0].question).toBe("سؤال صحيح");
  });

  it("documents the SQL scan bound (capped-flag input)", () => {
    // The overview sets `capped` when the candidate scan hits this bound —
    // pinned here so a casual bump can't silently un-honest the surface.
    expect(GAP_SCAN_CAP).toBe(1000);
  });
});
