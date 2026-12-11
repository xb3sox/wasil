import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";

import {
  checkDialectGate,
  DEFAULT_GATE_TOLERANCE,
  dialectBaselineFromReport,
  formatGateResult,
  loadEvalBaseline,
  toGenerationMode,
  writeEvalBaseline,
} from "./eval-gate";
import {
  buildExternalAnswersTemplate,
  externalAnswersSchema,
  formatArabicScoreTable,
  loadArabicDialectSet,
  responsesFromExternalAnswers,
  scoreArabicDialectRun,
} from "./golden-arabic";

import type { ArabicBenchmarkReport } from "./golden-arabic";

/**
 * Saudi dialect benchmark CLI (issue #42).
 *
 *   eval:ar                                   Wasil pipeline (needs Postgres)
 *   eval:ar -- --answers-template <file>      write an empty answers file
 *   eval:ar -- --answers <file>               score answers from another product
 *
 * Options: --dataset <file>, --report-out <file> (default
 * reports/arabic-dialect-report.md), --baseline <file> (default
 * docs/fixtures/eval-baseline.json). Paths are relative to the repo root.
 *
 * Gate (issue #614): a pipeline run is checked against the baseline of its
 * generation mode and exits 1 on a drop below the thresholds; a mode with no
 * baseline is report only. `--record-baseline` stores the run as the
 * baseline of its mode instead of checking it.
 */

interface CliOptions {
  reportOut: string;
  datasetPath?: string;
  answersPath?: string;
  templatePath?: string;
  baselinePath?: string;
  recordBaseline: boolean;
  system: string;
}

function parseCliArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    reportOut: "reports/arabic-dialect-report.md",
    system: "chatbase",
    recordBaseline: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--record-baseline") {
      options.recordBaseline = true;
      continue;
    }
    const value = argv[i + 1];
    if (value === undefined) break;
    const arg = argv[i];
    if (arg === "--report-out") options.reportOut = value;
    else if (arg === "--dataset") options.datasetPath = value;
    else if (arg === "--answers") options.answersPath = value;
    else if (arg === "--answers-template") options.templatePath = value;
    else if (arg === "--system") options.system = value;
    else if (arg === "--baseline") options.baselinePath = value;
    else continue;
    i += 1;
  }
  return options;
}

function writeFile(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, "utf8");
}

/** Resolves to the exit code: 1 when the gate failed. */
async function main(): Promise<number> {
  const options = parseCliArgs(process.argv.slice(2));
  const repoRoot = resolve(import.meta.dirname, "../../../../..");
  const datasetPath = options.datasetPath
    ? resolve(repoRoot, options.datasetPath)
    : undefined;

  if (options.templatePath) {
    const { dataset } = loadArabicDialectSet(datasetPath);
    const target = resolve(repoRoot, options.templatePath);
    const template = buildExternalAnswersTemplate(dataset, options.system);
    writeFile(target, `${JSON.stringify(template, null, 2)}\n`);
    process.stdout.write(
      `Wrote ${template.answers.length} empty answers to ${target}\n`,
    );
    return 0;
  }

  let report: ArabicBenchmarkReport;
  if (options.answersPath) {
    const { dataset, chunks } = loadArabicDialectSet(datasetPath);
    const external = externalAnswersSchema.parse(
      JSON.parse(readFileSync(resolve(repoRoot, options.answersPath), "utf8")),
    );
    if (external.datasetVersion !== dataset.version) {
      throw new Error(
        `Answers are for ${external.datasetVersion}, dataset is ${dataset.version}`,
      );
    }
    report = scoreArabicDialectRun({
      system: external.system,
      generationMode: "manual",
      dataset,
      chunks,
      responses: responsesFromExternalAnswers(external),
    });
  } else {
    // Loaded lazily: only the pipeline run needs the database.
    const { runArabicDialectBenchmark } = await import("./benchmark-runner");
    // --no-query-rewrite: the pipeline without the first-turn rewrite
    // (issue #616), to compare a run with and without it.
    report = await runArabicDialectBenchmark({
      datasetPath,
      queryRewrite: !process.argv.includes("--no-query-rewrite"),
    });
  }

  let markdown = formatArabicScoreTable(report);
  let exitCode = 0;
  // Only a Wasil pipeline run is gated: hand-collected answers are not.
  if (!options.answersPath) {
    const baselinePath = options.baselinePath
      ? resolve(repoRoot, options.baselinePath)
      : undefined;
    const baseline = loadEvalBaseline(baselinePath);
    const mode = toGenerationMode(report.generationMode);
    if (options.recordBaseline) {
      baseline.dialect[mode] = dialectBaselineFromReport(report, {
        tolerance: DEFAULT_GATE_TOLERANCE[mode],
        recordedAt: report.timestamp,
      });
      writeEvalBaseline(baseline, baselinePath);
      markdown += `\nRecorded this run as the \`${mode}\` baseline.\n`;
    } else {
      const gate = checkDialectGate(report, baseline.dialect[mode]);
      markdown += `\n${formatGateResult(`Dialect gate (${mode})`, gate)}`;
      if (gate.status === "failed") exitCode = 1;
    }
  }

  writeFile(resolve(repoRoot, options.reportOut), markdown);
  const stepSummaryPath = process.env.GITHUB_STEP_SUMMARY?.trim();
  if (stepSummaryPath) appendFileSync(stepSummaryPath, `${markdown}\n`, "utf8");
  process.stdout.write(markdown);
  return exitCode;
}

main()
  .then((exitCode) => process.exit(exitCode))
  .catch((error: unknown) => {
    const message =
      error instanceof Error ? (error.stack ?? error.message) : String(error);
    process.stderr.write(`Arabic dialect benchmark crashed: ${message}\n`);
    process.exit(1);
  });
