import { describe, expect, it } from "vitest";

import { csvCell, toExportCsv, toExportJson } from "./export-format";

const data = {
  exportedAt: new Date("2030-01-02T03:04:05.000Z"),
  includesInternalNotes: true,
  conversation: {
    id: "c1",
    channel: "widget",
    status: "closed",
    agentName: "Agent",
    title: null,
    createdAt: new Date("2030-01-01T00:00:00.000Z"),
    contact: null,
  },
  messages: [
    {
      id: "m1",
      createdAt: new Date("2030-01-01T00:00:01.000Z"),
      senderType: "visitor",
      content: "مرحبا، أبي أحجز",
      deliveryStatus: "sent",
    },
    {
      id: "m2",
      createdAt: new Date("2030-01-01T00:00:02.000Z"),
      senderType: "note",
      content: "VIP",
      deliveryStatus: "sent",
    },
  ],
};

describe("csvCell", () => {
  it.each([
    ["=1+1", "'=1+1"],
    ["+966500000000", "'+966500000000"],
    ["-2", "'-2"],
    ["@SUM(A1)", "'@SUM(A1)"],
    ["\tcmd", "'\tcmd"],
    ["\rcmd", '"\'\rcmd"'],
    [" =1+1", "' =1+1"],
    ["＝1+1", "'＝1+1"],
    ["＠SUM(A1)", "'＠SUM(A1)"],
    ["\n=1", '"\'\n=1"'],
  ])("neutralises formula-looking %j", (input, expected) => {
    expect(csvCell(input)).toBe(expected);
  });

  it("quotes delimiters, quotes and line breaks, and leaves plain text", () => {
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("a\nb")).toBe('"a\nb"');
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a=b")).toBe("a=b");
    expect(csvCell(null)).toBe("");
  });
});

describe("conversation export", () => {
  it("writes CSV with a BOM, CRLF rows and the internal-note flag", () => {
    const csv = toExportCsv(data);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv.slice(1).split("\r\n")).toEqual([
      "message_id,created_at,sender,internal_note,delivery_status,content",
      "m1,2030-01-01T00:00:01.000Z,visitor,no,sent,مرحبا، أبي أحجز",
      "m2,2030-01-01T00:00:02.000Z,note,yes,sent,VIP",
      "",
    ]);
  });

  it("writes JSON with ISO dates and marks internal notes", () => {
    const json = JSON.parse(toExportJson(data)) as {
      exportedAt: string;
      includesInternalNotes: boolean;
      messages: { id: string; internalNote: boolean; sender: string }[];
    };
    expect(json.exportedAt).toBe("2030-01-02T03:04:05.000Z");
    expect(json.includesInternalNotes).toBe(true);
    expect(json.messages.map((m) => [m.id, m.sender, m.internalNote])).toEqual([
      ["m1", "visitor", false],
      ["m2", "note", true],
    ]);
  });
});
