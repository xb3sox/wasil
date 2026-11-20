import { describe, expect, it } from "vitest";
import { bm25Scores, buildEmbedding, cosine, expandQueryTokens } from "@/lib/server/rag";

/**
 * Retrieval evaluation harness (ISSUE-121, D36 — the eval-harness-first law).
 *
 * Mission context: "Agent testing & evaluation … Arabic and English
 * evaluations … retrieval accuracy measurements". This suite is the
 * retrieval layer's share of that: a fixed golden corpus (Arabic perfume
 * store, the demo agent's domain) + golden queries (MSA, Saudi/Gulf
 * dialect, tashkeel/tatweel stress, English-via-expansion, and
 * must-MISS queries) pinned against the BM25 ranker.
 *
 * LAW (D36): any future retrieval change (tokenizer tweak, BM25 params,
 * pgvector swap, reranker) must keep this suite green or consciously
 * re-baseline it WITH evidence in the issue — never silently.
 *
 * It also regression-compares against the legacy tfidf-v1 scorer
 * (TF-cosine, no IDF) reconstructed inline: BM25 must be ≥ legacy on
 * hit@1 across the golden set, and strictly better on an engineered IDF
 * trap (a common-term lure the old scorer fell into).
 */

// ─── Golden corpus (fixed — do not edit without re-baselining) ───

const CORPUS: { id: string; text: string }[] = [
  {
    id: "shipping",
    text:
      "سياسة الشحن والتوصيل: شحن داخل مدينة الرياض بسعر 20 ريالًا ويصل خلال 24 ساعة. الشحن إلى دول الخليج 30 ريالًا ويستغرق من يومين إلى 3 أيام. الشحن الدولي يبدأ من 60 ريالًا ويستغرق من 5 إلى 10 أيام. الشحن مجاني لكل الطلبات التي تتجاوز 300 ريال داخل المملكة ودول الخليج.",
  },
  {
    id: "returns",
    text:
      "الاستبدال والاسترداد: يمكنك إرجاع أي منتج خلال 14 يومًا من تاريخ الاستلام بشرط وجود الفاتورة وأن يكون المنتج بحالته الأصلية ولم يُفتح. تتم معالجة استرداد المبلغ على نفس وسيلة الدفع خلال 5 أيام عمل. العطور المفتوحة غير قابلة للإرجاع لأسباب صحية.",
  },
  {
    id: "payments",
    text:
      "طرق الدفع المتاحة: بطاقة مدى، فيزا، ماستركارد، أبل باي، والتحويل البنكي. جميع المدفوعات مشفرة وآمنة. الدفع عند الاستلام غير متاح حاليًا. يتم إصدار فاتورة ضريبية إلكترونية لكل طلب.",
  },
  {
    id: "hours",
    text:
      "أوقات العمل والدوام: الدوام في الفروع يوميًا من 9 صباحًا حتى 11 مساءً. خدمة العملاء عبر الهاتف متاحة 12 ساعة يوميًا من 9 صباحًا حتى 9 مساءً. الدردشة الذكية متاحة على مدار الساعة طوال أيام الأسبوع.",
  },
  {
    id: "warranty",
    text:
      "الضمان: نقدم ضمانًا لمدة سنتين على أجهزة الفواحات والتوزيع الكهربائية، وضمان سنة واحدة على الملحقات والأدوات. لا يشمل الضمان الأضرار الناتجة عن سوء الاستخدام. لتفعيل الضمان احتفظ بالفاتورة وتواصل معنا عبر الواتساب.",
  },
  {
    id: "giftwrap",
    text:
      "تغليف الهدايا: نقدم خدمة تغليف الهدايا بشكل مجاني لجميع الطلبات التي تتجاوز 200 ريال. يمكنك إضافة بطاقة إهداء مكتوبة بخط اليد عند إتمام الطلب. تتوفر أشرطة وأوراق تغليف بألوان متعددة حسب المناسبة.",
  },
  {
    id: "tracking",
    text:
      "تتبع الطلب: بعد شحن طلبك نرسل لك رسالة واتساب تحتوي على رقم التتبع. يمكنك متابعة حالة الطلب من صفحة حسابي في الموقع. إذا تأخر الطلب عن الموعد المتوقع تواصل معنا وسنتحقق فورًا مع شركة الشحن.",
  },
  {
    id: "branches",
    text:
      "الفروع: لدينا ثلاثة فروع في المملكة — الرياض حي العليا، جدة طريق الكورنيش، والدمام حي الشاطئ. يعمل جميعها بنفس الأسعار والعروض. متجرنا الإلكتروني يخدم جميع مدن المملكة والخليج.",
  },
  {
    id: "loyalty",
    text:
      "برنامج الولاء: مع كل طلب تجمع نقاط ولاء قابلة للاستبدال بخصومات على العطور. خصم ترحيبي 10% لأول طلب. عطور نيش وعطور حصرية ومجموعات عطور محدودة لأعضاء البرنامج مع عينات مجانية.",
  },
  {
    id: "store-en",
    text:
      "About our store: we are a Saudi perfume house crafting luxury fragrances since 1995. Our perfumes include oud, floral, and fresh scents for men and women. Every bottle comes with a certificate and is guaranteed authentic.",
  },
];

// ─── Golden queries (id = expected top-1 doc) ───

const GOLDEN: { q: string; expect: string; note: string }[] = [
  { q: "كم سعر الشحن داخل الرياض؟", expect: "shipping", note: "MSA direct" },
  { q: "أبغى أعرف كم التوصيل للبحرين", expect: "shipping", note: "Gulf dialect (أبغى) + Gulf destination" },
  { q: "متى يوصل الشحن الدولي؟", expect: "shipping", note: "delivery timing" },
  { q: "وش أوقات الدوام عندكم؟", expect: "hours", note: "Saudi dialect (وش)" },
  { q: "الضـــمان كم ســـنة على الفواحة؟", expect: "warranty", note: "tatweel stress" },
  { q: "مَا هِيَ طَرُقُ الدَّفْعِ؟", expect: "payments", note: "tashkeel stress" },
  { q: "أرغب في إرجاع عطر اشتريته أمس", expect: "returns", note: "returns intent" },
  { q: "كم تستغرق عملية استرداد المبلغ؟", expect: "returns", note: "refund timing" },
  { q: "عندي هدية، هل فيه تغليف؟", expect: "giftwrap", note: "dialect-ish (فيه)" },
  { q: "وين ألقى رقم تتبع الطلب؟", expect: "tracking", note: "Gulf dialect (وين)" },
  { q: "وين فروعكم في جدة؟", expect: "branches", note: "Gulf dialect (وين)" },
  { q: "كيف أستفيد من نقاط الولاء؟", expect: "loyalty", note: "loyalty points" },
  { q: "how much is shipping to Riyadh?", expect: "shipping", note: "EN → AR via bilingual expansion" },
  { q: "what are your opening hours?", expect: "hours", note: "EN → AR via expansion (hours/open)" },
  { q: "I want a refund for my order", expect: "returns", note: "EN → AR via expansion (refund/order)" },
  { q: "do you offer gift wrapping?", expect: "giftwrap", note: "EN → AR via expansion (gift)" },
  { q: "are your perfumes authentic?", expect: "store-en", note: "EN direct match" },
];

// Miss queries: nothing in the corpus answers these — must return NO chunk
// above the production threshold (no hallucinated grounding).
const MISSES: { q: string; note: string }[] = [
  { q: "ما هي عاصمة اليابان؟", note: "fully out of domain (AR)" },
  { q: "recommend a laptop for programming", note: "fully out of domain (EN)" },
  { q: "هل تبيعون سيارات مستعملة؟", note: "adjacent-domain trap" },
];

// ─── Harness plumbing ───
// ISSUE-125 (R-1 review F4): the harness imports the PRODUCTION query
// pipeline (expandQueryTokens) instead of re-implementing it — the golden
// set can no longer silently diverge from retrieve()'s actual behavior
// (D36 eval-harness-first law).

const DOCS = CORPUS.map((d) => {
  const { vector, terms } = buildEmbedding(d.text);
  return { id: d.id, tf: vector, length: terms };
});

/** The production query pipeline, imported — see F4 note above. */
const queryTokensOf = expandQueryTokens;

const PRODUCTION_MIN_SCORE = 0.3; // retrieve() default (BM25 scale)

/** Production ranker: BM25 over expanded, normalized tokens. */
function bm25Top(query: string): { id: string; score: number }[] {
  const scores = bm25Scores(queryTokensOf(query), DOCS);
  return DOCS.map((d, i) => ({ id: d.id, score: scores[i] }))
    .filter((x) => x.score >= PRODUCTION_MIN_SCORE)
    .sort((a, b) => b.score - a.score);
}

/** Legacy tfidf-v1 scorer reconstructed for before/after comparison:
 *  TF-cosine, no IDF (the exact model ISSUE-121 replaced). */
function legacyTop(query: string): { id: string; score: number } {
  const qFreq: Record<string, number> = {};
  for (const t of queryTokensOf(query)) qFreq[t] = (qFreq[t] ?? 0) + 1;
  let best = { id: "", score: 0 };
  for (const d of DOCS) {
    const s = cosine(qFreq, d.tf);
    if (s > best.score) best = { id: d.id, score: s };
  }
  return best;
}

// ─── 1) Unit pins for the BM25 core ───

describe("bm25Scores (rag.ts core)", () => {
  it("returns [] for an empty corpus and 0s for an empty query", () => {
    expect(bm25Scores(["x"], [])).toEqual([]);
    expect(bm25Scores([], [{ tf: { x: 1 }, length: 5 }])).toEqual([0]);
  });

  it("scores non-matching docs at exactly 0", () => {
    expect(bm25Scores(["ضمان"], [{ tf: { شحن: 3 }, length: 10 }])).toEqual([0]);
  });

  it("rewards rare terms over common ones (IDF — the tfidf-v1 failure mode)", () => {
    const docs: { tf: Record<string, number>; length: number }[] = [
      { tf: { ضمان: 1 }, length: 10 }, // rare term (df=1)
      { tf: { عطور: 1 }, length: 10 }, // common term (df=3)
      { tf: { عطور: 1 }, length: 10 },
      { tf: { عطور: 1 }, length: 10 },
    ];
    const [rare, ...rest] = bm25Scores(["ضمان", "عطور"], docs);
    expect(rare).toBeGreaterThan(rest[0]); // rare beats common at equal tf/len
    expect(rest[0]).toBe(rest[2]); // identical docs score identically
  });
});

// ─── 2) Golden retrieval evaluation (production ranker) ───

describe("retrieval eval — golden set (BM25, threshold 0.3)", () => {
  for (const g of GOLDEN) {
    it(`hit@1: "${g.q}" → ${g.expect} (${g.note})`, () => {
      const ranked = bm25Top(g.q);
      expect(ranked.length).toBeGreaterThan(0);
      expect(ranked[0].id).toBe(g.expect);
    });
  }

  for (const m of MISSES) {
    it(`miss: "${m.q}" returns nothing (${m.note})`, () => {
      expect(bm25Top(m.q)).toEqual([]);
    });
  }

  it("every passing score is finite and ≥ threshold", () => {
    for (const g of GOLDEN) {
      for (const r of bm25Top(g.q)) {
        expect(Number.isFinite(r.score)).toBe(true);
        expect(r.score).toBeGreaterThanOrEqual(PRODUCTION_MIN_SCORE);
      }
    }
  });
});

// ─── 3) Before/after: BM25 vs legacy tfidf-v1 ───

describe("retrieval eval — BM25 vs legacy TF-cosine (before/after)", () => {
  it("BM25 hit@1 ≥ legacy hit@1 across the golden set (and is a full pass)", () => {
    let bm25Hits = 0;
    let legacyHits = 0;
    for (const g of GOLDEN) {
      if (bm25Top(g.q)[0]?.id === g.expect) bm25Hits += 1;
      if (legacyTop(g.q).id === g.expect) legacyHits += 1;
    }
    expect(bm25Hits).toBe(GOLDEN.length); // full pass under the production ranker
    expect(bm25Hits).toBeGreaterThanOrEqual(legacyHits);
  });

  it("strictly wins on an engineered IDF trap (common-term lure)", () => {
    // The loyalty doc repeats العطور (4×) in a short span — under TF-cosine
    // that common-term mass lures it above the warranty doc for a warranty
    // question. IDF makes الضمان (df=1) dominate the scoring.
    const q = "وش وضع الضمان مع العطور؟";
    expect(bm25Top(q)[0]?.id).toBe("warranty");
    const legacy = legacyTop(q);
    expect(legacy.id).not.toBe("warranty");
  });
});
