/* eslint-disable no-console -- CLI script: stdout IS the output channel */
/**
 * First-load JS budget checker (ISSUE-024) — Next 16 / Turbopack edition.
 *
 * Deterministic gate measured from the build artifacts themselves (Next 16
 * Turbopack prints no per-route size table and emits no
 * app-build-manifest.json — both spec assumptions were Next 14/15-era, so
 * the gate measures the real files instead):
 *
 *   1. sharedRootKB  — gzip of the chunks in `.next/build-manifest.json`
 *      rootMainFiles + polyfillFiles: the client JS floor EVERY app-router
 *      route pays before any page code. Ceiling: `sharedRootBudgetKB`.
 *   2. totalClientKB — gzip of ALL .js under `.next/static/chunks/` (the
 *      whole client tree; every route chunk feeds this total, so a
 *      regression on ANY route trips the gate). Ceiling: `totalClientBudgetKB`.
 *
 * The top-N heaviest chunks are printed for debuggability.
 * Per-route attribution is NOT available from Turbopack artifacts today —
 * documented in docs/QUALITY_BASELINE.md as an honest limitation; when Next
 * restores a per-route client manifest (or builds move off Turbopack),
 * extend this script rather than bypassing it.
 *
 * Exit codes: 0 = within budget · 1 = breach (or missing build artifacts).
 *
 * Baseline + budget rationale: docs/QUALITY_BASELINE.md — a PR that moves a
 * budget MUST update that doc in the same commit (rule, not code).
 */
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";

interface Budgets {
  sharedRootBudgetKB: number;   // gzip KB ceiling: rootMainFiles + polyfill
  totalClientBudgetKB: number;  // gzip KB ceiling: all client .js in static/chunks
  topN: number;                 // how many heaviest chunks to print
}

function fail(msg: string): never {
  console.error(`perf-budget: ${msg}`);
  process.exit(1);
}

const nextDir = resolve(process.cwd(), ".next");
const manifestPath = join(nextDir, "build-manifest.json");
const chunksDir = join(nextDir, "static", "chunks");

if (!existsSync(manifestPath) || !existsSync(chunksDir)) {
  fail(`no build artifacts at ${nextDir} — run \`bun run build\` first (CI does; sandboxes must not build beside the dev server, D18b).`);
}

const budgetsPath = resolve(process.cwd(), "perf-budgets.json");
const budgets: Budgets = JSON.parse(readFileSync(budgetsPath, "utf8"));

function gzipKB(file: string): number {
  return gzipSync(readFileSync(file)).length / 1024;
}

/** Walk every .js file under a dir (recursive). */
function walk(dir: string): string[] {
  const out: string[] = [];
  const visit = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) visit(p);
      else if (p.endsWith(".js")) out.push(p);
    }
  };
  visit(dir);
  return out;
}

// 1) shared root floor — files every route loads
const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
  rootMainFiles?: string[];
  polyfillFiles?: string[];
};
const rootFiles = [...(manifest.rootMainFiles ?? []), ...(manifest.polyfillFiles ?? [])]
  .map((p) => join(nextDir, p.replace(/^\//, "")))
  .filter((p) => existsSync(p));
if (rootFiles.length === 0) fail("build-manifest.json has no rootMainFiles/polyfillFiles — unexpected manifest shape?");
let sharedRootKB = 0;
for (const f of rootFiles) sharedRootKB += gzipKB(f);

// 2) total client tree
const allClient = walk(chunksDir);
let totalClientKB = 0;
const sized = allClient.map((f) => ({ f, kb: gzipKB(f) }));
for (const s of sized) totalClientKB += s.kb;

sized.sort((a, b) => b.kb - a.kb);
const rel = (p: string) => p.replace(`${nextDir}/`, "");

console.log("perf-budget: first-load JS gate (gzip transfer estimate, source: build artifacts)");
console.log(`  ${sharedRootKB <= budgets.sharedRootBudgetKB ? "✓" : "✗ BREACH"}  shared root floor            ${sharedRootKB.toFixed(1).padStart(8)} KB / ${budgets.sharedRootBudgetKB} KB   (${rootFiles.length} chunks)`);
console.log(`  ${totalClientKB <= budgets.totalClientBudgetKB ? "✓" : "✗ BREACH"}  total client JS tree         ${totalClientKB.toFixed(1).padStart(8)} KB / ${budgets.totalClientBudgetKB} KB   (${allClient.length} chunks)`);
const n = Math.min(budgets.topN ?? 5, sized.length);
console.log(`  heaviest chunks (top ${n}):`);
for (const s of sized.slice(0, n)) console.log(`        ${s.kb.toFixed(1).padStart(8)} KB  ${rel(s.f)}`);

if (sharedRootKB > budgets.sharedRootBudgetKB || totalClientKB > budgets.totalClientBudgetKB) {
  console.error("perf-budget: breach — see docs/QUALITY_BASELINE.md before moving any budget (moving one REQUIRES updating that doc in the same PR).");
  process.exit(1);
}
console.log("perf-budget: OK — within budget.");
