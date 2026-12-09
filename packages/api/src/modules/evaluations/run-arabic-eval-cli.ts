import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";

import { formatClarifyScoreTable } from "./clarify-eval";
import {
  buildExternalAnswersTemplate,
  externalAnswersSchema,
  formatArabicScoreTable,
  loadArabicDialectSet,
  responsesFromExternalAnswers,
  scoreArabicDialectRun,
} from "./golden-arabic";

import type { ClarifyBenchmarkReport } from "./clarify-eval";
import type { ArabicBenchmarkReport } from "./golden-arabic";

/**
 * Saudi dialect benchmark CLI (issue #42).
 *
 *   eval:ar                                   Wasil pipeline (needs Postgres)
 *   eval:ar -- --answers-template <file>      write an empty answers file
 *   eval:ar -- --answers <file>               score answers from another product
 *
 * Options: --dataset <file>, --report-out <file> (default
 * reports/arabic-dialect-report.md). Paths are relative to the repo root.
 */

interface CliOptions {
  reportOut: string;
  datasetPath?: string;
  answersPath?: string;
  templatePath?: string;
  system: string;
}

function parseCliArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    reportOut: "reports/arabic-dialect-report.md",
    system: "chatbase",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const value = argv[i + 1];
    if (value === undefined) break;
    const arg = argv[i];
    if (arg === "--report-out") options.reportOut = value;
    else if (arg === "--dataset") options.datasetPath = value;
    else if (arg === "--answers") options.answersPath = value;
    else if (arg === "--answers-template") options.templatePath = value;
    else if (arg === "--system") options.system = value;
    else continue;
    i += 1;
  }
  return options;
}

function writeFile(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, "utf8");
}

async function main(): Promise<void> {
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
    return;
  }

  let report: ArabicBenchmarkReport;
  // Clarifying questions (issue #622): pipeline runs only.
  let clarify: ClarifyBenchmarkReport | null = null;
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
    const run = await runArabicDialectBenchmark({ datasetPath });
    report = run;
    clarify = run.clarify;
  }

  const markdown = [
    formatArabicScoreTable(report),
    ...(clarify ? [formatClarifyScoreTable(clarify)] : []),
  ].join("\n");
  writeFile(resolve(repoRoot, options.reportOut), markdown);
  const stepSummaryPath = process.env.GITHUB_STEP_SUMMARY?.trim();
  if (stepSummaryPath) appendFileSync(stepSummaryPath, `${markdown}\n`, "utf8");
  process.stdout.write(markdown);
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    const message =
      error instanceof Error ? (error.stack ?? error.message) : String(error);
    process.stderr.write(`Arabic dialect benchmark crashed: ${message}\n`);
    process.exit(1);
  });
