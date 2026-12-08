import { describe, expect, it } from "vitest";

import {
  buildAnalysisPatch,
  newFieldKey,
  ruleValueChoices,
  splitOptions,
  toAnalysisDraft,
} from "./analysis";

import type { SavedAnalysisSettings } from "./analysis";

const SAVED: SavedAnalysisSettings = {
  fields: [
    { key: "f_order", name: "رقم الطلب", type: "text" },
    { key: "f_tier", name: "Tier", type: "enum", options: ["Gold", "Silver"] },
  ],
  rules: [{ field: "sentiment", equals: "negative", priority: "urgent" }],
  negativeSentimentHandoff: false,
};

describe("conversation analysis settings (issue #477)", () => {
  it("starts from the defaults: no fields, no rules, handoff off", () => {
    expect(toAnalysisDraft(null)).toEqual({
      fields: [],
      rules: [],
      negativeSentimentHandoff: false,
    });
  });

  it("reports no change for an untouched draft", () => {
    expect(buildAnalysisPatch(SAVED, toAnalysisDraft(SAVED))).toEqual({
      ok: true,
      patch: null,
    });
  });

  it("builds the PATCH body: trimmed names, enum options, rule actions", () => {
    const draft = toAnalysisDraft(SAVED);
    draft.negativeSentimentHandoff = true;
    draft.fields.push({
      key: "f_city",
      name: "  City ",
      type: "enum",
      options: "Riyadh، Jeddah, Riyadh",
    });
    draft.rules.push({
      id: 9,
      field: "f_city",
      equals: "Jeddah",
      priority: "none",
      labelIds: ["lbl_1"],
    });
    expect(buildAnalysisPatch(SAVED, draft)).toEqual({
      ok: true,
      patch: {
        fields: [
          ...SAVED.fields,
          {
            key: "f_city",
            name: "City",
            type: "enum",
            options: ["Riyadh", "Jeddah"],
          },
        ],
        rules: [
          ...SAVED.rules,
          { field: "f_city", equals: "Jeddah", labelIds: ["lbl_1"] },
        ],
        negativeSentimentHandoff: true,
      },
    });
  });

  it("points at the first invalid field or rule", () => {
    const blank = toAnalysisDraft(SAVED);
    blank.fields[1]!.name = " ";
    expect(buildAnalysisPatch(SAVED, blank)).toEqual({
      ok: false,
      error: "fieldName",
      index: 1,
    });

    const taken = toAnalysisDraft(SAVED);
    taken.fields[1]!.name = "رقم الطلب";
    expect(buildAnalysisPatch(SAVED, taken)).toMatchObject({
      ok: false,
      error: "fieldNameTaken",
    });

    const noOptions = toAnalysisDraft(SAVED);
    noOptions.fields[1]!.options = " , ";
    expect(buildAnalysisPatch(SAVED, noOptions)).toMatchObject({
      ok: false,
      error: "enumOptions",
    });

    const noAction = toAnalysisDraft(SAVED);
    noAction.rules[0]!.priority = "none";
    expect(buildAnalysisPatch(SAVED, noAction)).toEqual({
      ok: false,
      error: "ruleAction",
      index: 0,
    });

    const noValue = toAnalysisDraft(SAVED);
    noValue.rules[0]!.equals = "";
    expect(buildAnalysisPatch(SAVED, noValue)).toMatchObject({
      ok: false,
      error: "ruleValue",
    });

    // A rule on a field that was removed.
    const orphan = toAnalysisDraft(SAVED);
    orphan.rules.push({
      id: 3,
      field: "f_gone",
      equals: "x",
      priority: "high",
      labelIds: [],
    });
    expect(buildAnalysisPatch(SAVED, orphan)).toMatchObject({
      ok: false,
      error: "ruleField",
      index: 1,
    });
  });

  it("offers fixed values for sentiment, follow-up and enum fields", () => {
    const { fields } = toAnalysisDraft(SAVED);
    expect(ruleValueChoices("sentiment", fields)).toEqual([
      "positive",
      "neutral",
      "negative",
    ]);
    expect(ruleValueChoices("needs_follow_up", fields)).toEqual([
      "true",
      "false",
    ]);
    expect(ruleValueChoices("f_tier", fields)).toEqual(["Gold", "Silver"]);
    expect(ruleValueChoices("topic", fields)).toBeNull();
    expect(ruleValueChoices("f_order", fields)).toBeNull();
  });

  it("splits options on commas (Arabic too) and lines, and makes safe keys", () => {
    expect(splitOptions("أ، ب\nc, ,c")).toEqual(["أ", "ب", "c"]);
    expect(newFieldKey()).toMatch(/^f_[a-z0-9]{8}$/);
  });
});
