import { describe, expect, it } from "vitest";

import {
  insertCannedReply,
  matchCannedReplies,
  normalizeSearch,
  slashTokenAt,
} from "./canned";

const replies = [
  { id: "1", title: "Opening hours", body: "We are open 9 to 5." },
  { id: "2", title: "أهلاً وسهلاً", body: "حياك الله، كيف نخدمك؟" },
  { id: "3", title: "Refund policy", body: "Refunds take 5 days." },
  { id: "4", title: "ساعات العمل", body: "نعمل من ٩ صباحاً إلى ٥ مساءً" },
];

describe("normalizeSearch", () => {
  it("folds Arabic spelling variants and digits", () => {
    expect(normalizeSearch("أهلاً")).toBe(normalizeSearch("اهلا"));
    expect(normalizeSearch("مدرسة")).toBe(normalizeSearch("مدرسه"));
    expect(normalizeSearch("علـــى")).toBe(normalizeSearch("علي"));
    expect(normalizeSearch("٩")).toBe("9");
    expect(normalizeSearch("  Hello   World ")).toBe("hello world");
  });
});

describe("matchCannedReplies", () => {
  it("returns everything for an empty query", () => {
    expect(matchCannedReplies(replies, "")).toHaveLength(4);
  });

  it("finds Arabic titles without the diacritics or hamza", () => {
    expect(matchCannedReplies(replies, "اهلا").map((r) => r.id)).toEqual(["2"]);
    expect(matchCannedReplies(replies, "ساعات").map((r) => r.id)).toEqual([
      "4",
    ]);
  });

  it("searches the body and treats Arabic-Indic digits as digits", () => {
    expect(matchCannedReplies(replies, "9").map((r) => r.id)).toEqual([
      "1",
      "4",
    ]);
    expect(matchCannedReplies(replies, "حياك").map((r) => r.id)).toEqual(["2"]);
  });

  it("ranks title matches above body matches and needs every word", () => {
    expect(matchCannedReplies(replies, "refund").map((r) => r.id)).toEqual([
      "3",
    ]);
    expect(matchCannedReplies(replies, "open hours").map((r) => r.id)).toEqual([
      "1",
    ]);
    expect(matchCannedReplies(replies, "open nothing")).toEqual([]);
  });
});

describe("slashTokenAt", () => {
  it("opens at the start or after whitespace", () => {
    expect(slashTokenAt("/", 1)).toEqual({ start: 0, query: "" });
    expect(slashTokenAt("/ref", 4)).toEqual({ start: 0, query: "ref" });
    expect(slashTokenAt("Hi /ساع", 7)).toEqual({ start: 3, query: "ساع" });
  });

  it("stays shut inside words, urls and after a space", () => {
    expect(slashTokenAt("a/b", 3)).toBeNull();
    expect(slashTokenAt("https://x", 9)).toBeNull();
    expect(slashTokenAt("/ref ", 5)).toBeNull();
    expect(slashTokenAt("hello", 5)).toBeNull();
  });
});

describe("insertCannedReply", () => {
  it("replaces the rest of the word when the caret is inside it", () => {
    const value = "/hours later";
    const token = slashTokenAt(value, 4)!;
    expect(insertCannedReply(value, token, 4, "We open at 9.")).toEqual({
      value: "We open at 9. later",
      caret: 13,
    });
  });

  it("a virtual token inserts at the caret and keeps the next word", () => {
    const token = { start: 5, query: "", virtual: true };
    expect(insertCannedReply("Hello world", token, 5, " dear")).toEqual({
      value: "Hello dear world",
      caret: 10,
    });
  });

  it("replaces the token and keeps the text around it", () => {
    const value = "Hi /ref there";
    const token = slashTokenAt(value, 7)!;
    expect(insertCannedReply(value, token, 7, "Refunds take 5 days.")).toEqual({
      value: "Hi Refunds take 5 days. there",
      caret: 23,
    });
  });
});
