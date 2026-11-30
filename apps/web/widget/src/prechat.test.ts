import { describe, expect, it } from "vitest";

import {
  checkPre,
  isPhone,
  mustReview,
  pickPre,
  preErrorOf,
  preFieldsOf,
} from "./prechat";

describe("widget pre-chat form", () => {
  it("reads only known fields from the agent config", () => {
    expect(preFieldsOf(null)).toEqual([]);
    expect(preFieldsOf({ fields: "x" })).toEqual([]);
    expect(
      preFieldsOf({
        fields: [
          { key: "name", required: true },
          { key: "address", required: true },
          { key: "phone" },
        ],
      }),
    ).toEqual([
      { key: "name", required: true },
      { key: "phone", required: false },
    ]);
  });

  it("accepts the phone shapes the server accepts", () => {
    for (const ok of [
      "0501234567",
      "501234567",
      "966501234567",
      "+966 50 123 4567",
      "٠٥٠١٢٣٤٥٦٧",
      "+44 20 7946 0958",
      "011 234 5678",
    ]) {
      expect(isPhone(ok)).toBe(true);
    }
    for (const bad of ["12345", "0401234567", "0181234567", "+1", "phone"]) {
      expect(isPhone(bad)).toBe(false);
    }
  });

  it("flags required and invalid fields; optional empty ones pass", () => {
    const fields = [
      { key: "name" as const, required: true },
      { key: "email" as const, required: false },
      { key: "phone" as const, required: false },
    ];
    expect(checkPre(fields, {})).toEqual({ name: "required" });
    expect(
      checkPre(fields, {
        name: "Sara",
        email: "a@example,com.org",
        phone: "12",
      }),
    ).toEqual({ email: "invalid", phone: "invalid" });
    expect(checkPre(fields, { name: "Sara", phone: "0501234567" })).toEqual({});
  });

  it("maps the server's field errors, and nothing else", () => {
    expect(
      preErrorOf({ code: "widget.prechat_required", message: "name" }),
    ).toEqual({ key: "name", error: "required" });
    expect(
      preErrorOf({ code: "widget.prechat_invalid", message: "phone" }),
    ).toEqual({ key: "phone", error: "invalid" });
    expect(preErrorOf({ code: "error.validation", message: "name" })).toBe(
      null,
    );
    expect(preErrorOf(null)).toBe(null);
  });
});

describe("widget pre-chat fields changed by the owner", () => {
  const name = { key: "name" as const, required: true };
  const phone = { key: "phone" as const, required: false };
  it("asks again when fields were added or changed", () => {
    expect(mustReview([name], [name, phone])).toBe(true);
    expect(mustReview([name], [{ key: "name", required: false }])).toBe(true);
  });
  it("goes on when unchanged, turned off, or unknown", () => {
    expect(mustReview([name], [name])).toBe(false);
    expect(mustReview([name], [])).toBe(false);
    expect(mustReview([name], null)).toBe(false);
  });
});

describe("widget answers sent for the current fields", () => {
  it("keeps only fields still asked for", () => {
    const name = { key: "name" as const, required: true };
    expect(pickPre({ name: "Sara", email: "s@example.com" }, [name])).toEqual({
      name: "Sara",
    });
    expect(pickPre({ email: "s@example.com" }, [name])).toBeNull();
    expect(pickPre({ name: "Sara" }, [])).toBeNull();
  });
});
