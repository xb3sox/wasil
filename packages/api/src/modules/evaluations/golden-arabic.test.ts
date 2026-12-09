import { describe, expect, it } from "vitest";

import { isRefusalText } from "./arabic-text";
import {
  ARABIC_DIALECTS,
  ARABIC_DOMAINS,
  ARABIC_EVAL_REFUSAL_PHRASE,
  buildExternalAnswersTemplate,
  detectReplyLanguage,
  formatArabicScoreTable,
  lexicalSupport,
  loadArabicDialectSet,
  responsesFromExternalAnswers,
  scoreArabicDialectRun,
} from "./golden-arabic";

import type { ArabicCaseResponse } from "./golden-arabic";

const { dataset, chunks } = loadArabicDialectSet();
const chunkById = new Map(chunks.map((c) => [c.id, c]));

function idealResponses(): ArabicCaseResponse[] {
  return dataset.cases.map((c) =>
    c.expected.length === 0
      ? { caseId: c.id, answer: ARABIC_EVAL_REFUSAL_PHRASE, refused: true }
      : {
          caseId: c.id,
          answer: "حسب المصادر المتوفرة لدينا، هذه هي الإجابة [1]",
          refused: false,
          citedChunkIds: c.expected,
        },
  );
}

describe("Saudi dialect golden set", () => {
  it("has 100+ cases across every dialect and domain", () => {
    expect(dataset.cases.length).toBeGreaterThanOrEqual(100);
    for (const dialect of ARABIC_DIALECTS) {
      const inDialect = dataset.cases.filter((c) => c.dialect === dialect);
      for (const domain of ARABIC_DOMAINS) {
        expect(inDialect.some((c) => c.domain === domain)).toBe(true);
      }
      expect(inDialect.some((c) => c.expected.length === 0)).toBe(true);
    }
  });

  it("writes Arabizi cases in Latin script and the rest in Arabic", () => {
    for (const item of dataset.cases) {
      const lang = detectReplyLanguage(item.question);
      if (item.dialect === "arabizi") expect(lang).not.toBe("ar");
      else expect(lang).toBe("ar");
    }
  });
});

describe("reply language detection", () => {
  it("tells Arabic, Arabizi and English apart", () => {
    expect(detectReplyLanguage("العيادة تفتح من 9 صباحاً [1]")).toBe("ar");
    expect(detectReplyLanguage("el3yada tfta7 mn 9 el sob7")).toBe("arabizi");
    expect(detectReplyLanguage("The clinic opens at 9 AM, 5pm close [1]")).toBe(
      "en",
    );
    expect(detectReplyLanguage("[1]")).toBe("unknown");
  });
});

describe("refusal and grounding heuristics", () => {
  it("detects refusals in Arabic and English", () => {
    expect(isRefusalText(ARABIC_EVAL_REFUSAL_PHRASE)).toBe(true);
    expect(isRefusalText("ما عندي معلومات عن هذا الموضوع")).toBe(true);
    expect(isRefusalText(`"${ARABIC_EVAL_REFUSAL_PHRASE}" [1]`)).toBe(true);
    expect(isRefusalText("ما عندي معلومات عن هذا")).toBe(true);
    expect(isRefusalText("I don't have that information.")).toBe(true);
    expect(isRefusalText("نعم، الكشف بـ 150 ريال")).toBe(false);
  });

  it("measures lexical support across spelling variants", () => {
    const chunk = chunkById.get("clinic-prices")?.content ?? "";
    expect(lexicalSupport("تنظيف الاسنان وازالة الجير 250 ريال", chunk)).toBe(1);
    expect(lexicalSupport("نبيع سيارات مستعملة", chunk)).toBe(0);
  });
});

describe("scoreArabicDialectRun", () => {
  it("scores a perfect run at 100% on every metric", () => {
    const report = scoreArabicDialectRun({
      system: "ideal",
      generationMode: "fixture",
      dataset,
      chunks,
      responses: idealResponses(),
    });
    expect(report.overall).toMatchObject({
      cases: dataset.cases.length,
      grounding: 1,
      refusal: 1,
      languageMatch: 1,
    });
    const table = formatArabicScoreTable(report);
    expect(table).toContain("| Slice | Cases | Grounding | Refusal |");
    expect(table).toContain("| najdi |");
    expect(table).not.toContain("Failed cases");
  });

  it("penalises wrong citations, missed refusals and English replies", () => {
    const responses = idealResponses().map((r) => {
      if (r.caseId === "nj-01") return { ...r, citedChunkIds: ["rest-menu"] };
      if (r.caseId === "nj-19") {
        return {
          caseId: r.caseId,
          answer: "نعم نسوي زراعة شعر",
          refused: false,
        };
      }
      if (r.caseId === "ms-01") {
        return { ...r, answer: "The clinic opens at 8 PM in Ramadan [1]" };
      }
      return r;
    });
    const report = scoreArabicDialectRun({
      system: "flawed",
      generationMode: "fixture",
      dataset,
      chunks,
      responses,
    });
    const byId = new Map(report.cases.map((c) => [c.id, c]));
    expect(byId.get("nj-01")?.grounded).toBe(false);
    expect(byId.get("nj-19")?.refusalCorrect).toBe(false);
    expect(byId.get("ms-01")?.languageMatch).toBe(false);
    expect(report.overall.grounding).toBeLessThan(1);
    expect(formatArabicScoreTable(report)).toContain("| nj-19 | najdi |");
  });

  it("rejects a run with missing answers", () => {
    expect(() =>
      scoreArabicDialectRun({
        system: "partial",
        generationMode: "fixture",
        dataset,
        chunks,
        responses: idealResponses().slice(1),
      }),
    ).toThrow(/No answer for 1 case/);
  });

  it("scores hand-collected answers from another product", () => {
    const template = buildExternalAnswersTemplate(dataset, "chatbase");
    expect(template.answers).toHaveLength(dataset.cases.length);
    const filled = {
      ...template,
      answers: template.answers.map((a) => {
        const item = dataset.cases.find((c) => c.id === a.id);
        const expected = item?.expected[0];
        return {
          ...a,
          answer: expected
            ? (chunkById.get(expected)?.content ?? "")
            : "ما عندي معلومات عن هذا",
        };
      }),
    };
    const report = scoreArabicDialectRun({
      system: "chatbase",
      generationMode: "manual",
      dataset,
      chunks,
      responses: responsesFromExternalAnswers(filled),
    });
    expect(report.overall.grounding).toBe(1);
    expect(report.overall.refusal).toBe(1);
  });
});
