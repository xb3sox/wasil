import { describe, expect, it } from "vitest";

import { splitBidiIsolates } from "./bidi";

const isolated = (text: string) =>
  splitBidiIsolates(text)
    .filter((segment) => segment.isolate)
    .map((segment) => segment.text);

describe("splitBidiIsolates", () => {
  it("isolates phone numbers, emails, URLs and order IDs in Arabic text", () => {
    expect(
      isolated(
        "مرحبا، اتصل على +966 50 123 4567 أو راسل help@wasil.sa، الرابط https://wasil.sa/track؟ طلبك ORD-1042 و #88",
      ),
    ).toEqual([
      "+966 50 123 4567",
      "help@wasil.sa",
      "https://wasil.sa/track",
      "ORD-1042",
      "#88",
    ]);
  });

  it("isolates Arabic-Indic phone numbers", () => {
    expect(isolated("رقمي ٠٥٠١٢٣٤٥٦٧ شكرا")).toEqual(["٠٥٠١٢٣٤٥٦٧"]);
  });

  it("leaves short numbers and plain words alone", () => {
    expect(isolated("السعر 120 ريال لمدة 3 أيام، iPhone Pro")).toEqual([]);
  });

  it("keeps every character in order", () => {
    const text = "Call +1 (555) 010-9999, then visit www.example.com.";
    expect(
      splitBidiIsolates(text)
        .map((segment) => segment.text)
        .join(""),
    ).toBe(text);
    expect(isolated(text)).toEqual(["+1 (555) 010-9999", "www.example.com"]);
  });
});
