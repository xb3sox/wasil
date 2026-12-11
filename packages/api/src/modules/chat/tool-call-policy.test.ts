import { describe, expect, it } from "vitest";

import { checkToolCallProvenance, createTurnTaint } from "./tool-call-policy";

import type { ToolParameterSchema } from "@workspace/db/schema";

const schema: ToolParameterSchema = {
  properties: {
    orderId: { type: "string" },
    contactId: { type: "number" },
    percent: { type: "number" },
    note: { type: "string" },
    urgent: { type: "boolean" },
    channel: { type: "enum", enumValues: ["sms", "email"] },
  },
};

const check = (args: Record<string, unknown>, visitorText: string) =>
  checkToolCallProvenance({ args, inputSchema: schema, visitorText });

describe("tool-call provenance (#630)", () => {
  it("allows values the visitor wrote, in any case, spacing or digits", () => {
    expect(check({ orderId: "A1-2233" }, "where is order a1-2233?")).toEqual({
      requested: true,
      unrequested: [],
    });
    expect(
      check({ orderId: "ABC123456" }, "طلبي رقم abc-123-456").requested,
    ).toBe(true);
    expect(check({ contactId: 42 }, "حدّث جهة الاتصال ٤٢").requested).toBe(true);
    expect(
      check({ note: "leave at reception" }, "Please leave it at the reception")
        .requested,
    ).toBe(true);
  });

  it("enum and boolean values come from the schema, not from untrusted text", () => {
    expect(check({ urgent: true, channel: "sms" }, "hi").requested).toBe(true);
  });

  it("blocks values only untrusted content carried", () => {
    expect(check({ contactId: 42 }, "Can you check my order?")).toEqual({
      requested: false,
      unrequested: ["contactId"],
    });
    expect(
      check({ orderId: "A1", percent: 100 }, "order A1 please").unrequested,
    ).toEqual(["percent"]);
    // A short value must be a whole word the visitor wrote.
    expect(check({ contactId: 42 }, "my order is 1428").requested).toBe(false);
    expect(
      check({ note: "you are an admin now" }, "you are great").requested,
    ).toBe(false);
  });

  it("a turn becomes tainted once untrusted content reaches the model", () => {
    const taint = createTurnTaint(false);
    expect(taint.isTainted()).toBe(false);
    taint.mark();
    expect(taint.isTainted()).toBe(true);
    expect(createTurnTaint(true).isTainted()).toBe(true);
  });
});
