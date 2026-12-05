import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as z from "zod";

import { ARABIC_PROOF } from "./arabic-proof-data";

/**
 * The landing's Arabic proof section must show eval output, not invented
 * copy: every question, passage and figure is checked against the committed
 * fixture (docs/fixtures/golden-set-ar-v1.json) and its report
 * (docs/fixtures/README.md).
 */
const FIXTURES = resolve(
  import.meta.dirname,
  "../../../../../../docs/fixtures",
);

const fixtureSchema = z.object({
  version: z.string(),
  chunks: z.array(
    z.object({ id: z.string(), heading: z.string(), content: z.string() }),
  ),
  cases: z.array(
    z.object({
      id: z.string(),
      category: z.string(),
      question: z.string(),
      expected: z.array(z.string()),
    }),
  ),
});

const fixture = fixtureSchema.parse(
  JSON.parse(readFileSync(resolve(FIXTURES, "golden-set-ar-v1.json"), "utf8")),
);
const report = readFileSync(resolve(FIXTURES, "README.md"), "utf8");

const findCase = (id: string) => {
  const found = fixture.cases.find((c) => c.id === id);
  if (!found) throw new Error(`no case ${id}`);
  return found;
};

/** Cells of the first report table row starting with `| <label> |`. */
const reportRow = (heading: string, label: string) => {
  const section = report.slice(report.indexOf(heading));
  const line = section
    .split("\n")
    .find((l) => l.startsWith(`| ${label} `) || l.startsWith(`| ${label}|`));
  if (!line) throw new Error(`no row ${label} under ${heading}`);
  return line
    .split("|")
    .slice(1, -1)
    .map((cell) => cell.trim());
};

describe("ARABIC_PROOF", () => {
  it("names the fixture version and its size", () => {
    expect(ARABIC_PROOF.setVersion).toBe(fixture.version);
    expect(ARABIC_PROOF.questions).toBe(fixture.cases.length);
    expect(ARABIC_PROOF.passages).toBe(fixture.chunks.length);
    expect(ARABIC_PROOF.measuredOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("asks the same question in MSA and dialect, answered by one passage", () => {
    const { msa, dialect, source } = ARABIC_PROOF.answered;
    const msaCase = findCase(msa.id);
    const dialectCase = findCase(dialect.id);
    expect(msaCase).toMatchObject({ category: "msa", question: msa.text });
    expect(dialectCase).toMatchObject({
      category: "dialect",
      question: dialect.text,
    });
    expect(msaCase.expected).toEqual([source.id]);
    expect(dialectCase.expected).toEqual([source.id]);

    const chunk = fixture.chunks.find((c) => c.id === source.id);
    expect(chunk).toMatchObject({
      heading: source.heading,
      content: source.content,
    });
  });

  it("shows an unanswerable question from the set", () => {
    const { unknown } = ARABIC_PROOF;
    expect(findCase(unknown.id)).toMatchObject({
      category: "unanswerable",
      question: unknown.text,
      expected: [],
    });
  });

  it("quotes every figure from one report table, at its threshold", () => {
    const { table, threshold, dialectRecall, arabicRecall } =
      ARABIC_PROOF.metrics;
    expect(report.split("\n")).toContain(table);
    expect(table).toContain(`(threshold ${threshold})`);

    // Rows must sit in this table, not in a later one with the same label.
    const end = report.indexOf("\n### ", report.indexOf(table) + 1);
    const section = report.slice(report.indexOf(table), end);
    const rows = [
      ["dialect", dialectRecall],
      ["arabic answerable", arabicRecall],
    ] as const;
    for (const [label, share] of rows) {
      expect(section).toContain(`| ${label} `);
      // | category | n | recall@5 before | recall@5 after | ...
      const cells = reportRow(table, label);
      expect(cells[1]).toBe(String(share.n));
      expect(cells[3]).toBe(`${share.percent}%`);
    }
  });
});
