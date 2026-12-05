/**
 * Eval output shown by the landing's Arabic proof section (#122). Copied from
 * docs/fixtures/golden-set-ar-v1.json (questions, passage) and the report in
 * docs/fixtures/README.md (figures); arabic-proof-data.test.ts fails when
 * they drift apart. Re-run the eval and update `measuredOn` with them:
 * `pnpm -F @workspace/api exec vitest run src/test/arabic-retrieval-eval.test.ts`.
 */

interface EvalQuestion {
  /** Case id in the fixture. */
  id: string;
  text: string;
}

interface EvalShare {
  /** Questions in the category. */
  n: number;
  percent: number;
}

interface ArabicProof {
  setVersion: string;
  /** Date of the eval run the figures come from (YYYY-MM-DD). */
  measuredOn: string;
  questions: number;
  passages: number;
  answered: {
    msa: EvalQuestion;
    dialect: EvalQuestion;
    source: { id: string; heading: string; content: string };
  };
  unknown: EvalQuestion;
  metrics: {
    /** Ranking: the right passage among the top 5 for dialect questions. */
    dialectRecall: EvalShare;
    /** Pipeline at the production threshold: unanswerable questions refused. */
    unanswerableRefused: EvalShare;
  };
}

export const ARABIC_PROOF: ArabicProof = {
  setVersion: "ar-v1",
  measuredOn: "2026-12-05",
  questions: 73,
  passages: 24,
  answered: {
    msa: { id: "msa-06", text: "ما هي طرق الدفع المتاحة في المتجر؟" },
    dialect: { id: "dia-05", text: "ايش طرق الدفع اللي عندكم؟" },
    source: {
      id: "store-payment",
      heading: "طرق الدفع",
      content:
        "طرق الدفع: نقبل البطاقات البنكية والبطاقات الائتمانية والتحويل البنكي. الدفع عند الاستلام متاح برسوم إضافية 15 ريالاً، ويمكنك تقسيط المبلغ على 4 دفعات بدون فوائد للطلبات فوق 200 ريال.",
    },
  },
  unknown: { id: "un-04", text: "هل عندكم سوشي؟" },
  metrics: {
    dialectRecall: { n: 11, percent: 91 },
    unanswerableRefused: { n: 10, percent: 100 },
  },
};
