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

  it("quotes the figures the report states", () => {
    const { dialectRecall, unanswerableRefused } = ARABIC_PROOF.metrics;
    const ranking = reportRow("### golden-set-ar-v1, ranking", "dialect");
    // | category | n | recall@5 before | recall@5 after | ...
    expect(ranking[1]).toBe(String(dialectRecall.n));
    expect(ranking[3]).toBe(`${dialectRecall.percent}%`);

    const pipeline = reportRow(
      "### golden-set-ar-v1, pipeline",
      "unanswerable",
    );
    // ... | unanswerable FP before | after |
    expect(pipeline[1]).toBe(String(unanswerableRefused.n));
    expect(pipeline.at(-1)).toBe(`${100 - unanswerableRefused.percent}%`);
  });
});
