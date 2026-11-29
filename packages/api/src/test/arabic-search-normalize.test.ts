import { describe, expect, it } from "vitest";
import * as z from "zod";

import { sql } from "@workspace/db";
import { db } from "@workspace/db/server";

/**
 * Unit tests for the search normaliser (migration 0033). It lives in SQL so
 * the stored chunk vector (generated column) and the query builder share one
 * implementation; these tests call it directly.
 */

async function scalar(query: ReturnType<typeof sql>): Promise<string | null> {
  const rows = z
    .array(z.object({ v: z.string().nullable() }))
    .parse(await db.execute(query));
  return rows[0]?.v ?? null;
}

const normalize = (text: string) =>
  scalar(sql`SELECT kb_search_normalize(${text}) AS v`);
const expand = (text: string) =>
  scalar(sql`SELECT kb_search_expand_prefixes(${text}) AS v`);
const queryOf = (text: string) =>
  scalar(sql`SELECT kb_search_query(${text})::text AS v`);
async function matches(doc: string, question: string): Promise<boolean> {
  const rows = z
    .array(z.object({ v: z.boolean().nullable() }))
    .parse(
      await db.execute(
        sql`SELECT kb_search_document(${doc}) @@ kb_search_query(${question}) AS v`,
      ),
    );
  return rows[0]?.v === true;
}

describe("kb_search_normalize", () => {
  it.each([
    ["strips tashkeel", "مَا هِيَ أَسْعَارُ", "ما هي اسعار"],
    ["strips tatweel", "الأســـعار", "الاسعار"],
    ["unifies alef/hamza forms", "أإآٱا", "ااااا"],
    ["folds alef maqsura and taa marbuta", "مستشفى العيادة", "مستشفي العياده"],
    ["folds hamza on waw and ya", "مسؤول الائتمان", "مسوول الايتمان"],
    ["maps Arabic-Indic digits", "٠١٢٣٤٥٦٧٨٩", "0123456789"],
    ["maps Eastern Arabic-Indic digits", "۰۱۲۳۴۵۶۷۸۹", "0123456789"],
    ["lowercases Latin", "ClearFit SAR", "clearfit sar"],
    ["keeps punctuation and spaces", "كم السعر؟ (ريال)", "كم السعر؟ (ريال)"],
  ])("%s", async (_name, input, expected) => {
    expect(await normalize(input)).toBe(expected);
  });
});

describe("kb_search_expand_prefixes", () => {
  it.each([
    ["article", "التوصيل", "التوصيل توصيل"],
    ["waw + article", "والتوصيل", "والتوصيل التوصيل توصيل"],
    ["lam-lam", "للعائلات", "للعائلات لعائلات عائلات"],
    ["waw + ba + article", "وبالفحم", "وبالفحم بالفحم فحم"],
    ["single-letter prefix", "بسعر", "بسعر سعر"],
    [
      "keeps trailing punctuation outside the word",
      "(التوصيل؟)",
      "(التوصيل توصيل؟)",
    ],
  ])("%s", async (_name, input, expected) => {
    expect(await expand(input)).toBe(expected);
  });

  it.each(["بيت", "كم", "ورد", "الى", "لك", "hello والد"])(
    "leaves short words whole: %s",
    async (input) => {
      const out = await expand(input);
      if (input === "hello والد") {
        // ال + 1 letter is not stripped; و + 3 letters is.
        expect(out).toBe("hello والد الد");
      } else {
        expect(out).toBe(input);
      }
    },
  );
});

describe("kb_search_query", () => {
  it("drops Arabic, Gulf dialect and English function words", async () => {
    expect(await queryOf("وش أوقات الدوام عندكم؟")).toBe(
      "'الدوام' | 'اوقات' | 'دوام'",
    );
    expect(await queryOf("How much is the kids meal?")).toBe(
      "'kid' | 'kids' | 'meal'",
    );
    // the whole stock English stop list applies, not only a custom subset
    expect(await queryOf("where is the parking?")).toBe("'park' | 'parking'");
  });

  it("is NULL when only function words remain", async () => {
    expect(await queryOf("وش؟ how is it")).toBeNull();
    expect(await queryOf("")).toBeNull();
  });

  it("quotes lexemes safely", async () => {
    expect(await queryOf("o'reilly & | ! :* \\")).not.toBeNull();
  });

  it.each([
    ["hamza + taa marbuta", "أوقات العمل في العيادة", "اوقات العمل في العياده"],
    ["tashkeel + tatweel", "قائمة الأسعار", "قَائِمـــة الأَسْعَار"],
    ["alef maqsura", "موقف مجاني", "موقف مجانى"],
    ["digits", "مجاني فوق 299 ريال", "فوق ٢٩٩"],
    ["attached prefixes", "قسم للعائلات", "وللعائلات"],
    ["prefix on the chunk side", "على الفحم", "وبالفحم"],
    ["English stemming", "free valet parking", "parks"],
    [
      "code-switching",
      "the Royal Majdool Box costs 120 SAR",
      "كم سعر Royal Majdool Box؟",
    ],
  ])("matches across %s", async (_name, doc, question) => {
    expect(await matches(doc, question)).toBe(true);
  });

  it("does not match unrelated text", async () => {
    expect(await matches("سياسة الاسترجاع خلال 7 أيام", "هل عندكم سوشي؟")).toBe(
      false,
    );
  });
});
