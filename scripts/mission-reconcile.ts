#!/usr/bin/env bun
/**
 * Mission Control reconciliation engine (ISSUE-098 / D27).
 *
 * Independent-verification pass over `mission/state.json`:
 *  1. schema validation (exit 1 on malformed state — never serve drift as truth)
 *  2. tracker cross-check: every referenced ISSUE-NNN must exist in issues/;
 *     ANY issue number found in more than one folder is flagged (ISSUE-100:
 *     duplication is illegal — the master index is the source of truth)
 *  3. evidence commit pins must exist in git history AND be in HEAD's lineage
 *     (a pin outside the current lineage — rebase/rewrite — invalidates the
 *     claim → warning + exit code)
 *  4. optional regression pass (--with-tests): runs the suite; on failure the
 *     verified→implemented demotion loop fires (compute.demoteOnRegression);
 *     on success the verification stamp (product.commit) advances to HEAD —
 *     ONLY a green suite may claim "this code is verified" (ISSUE-099 / D28:
 *     a plain reconcile never re-stamps, so bookkeeping commits cannot fake
 *     freshness)
 *  5. refreshes the product stamp and writes state back atomically when
 *     anything changed, appending history events
 *
 * Usage: bun run mission:reconcile [--with-tests]
 * Agents run this after meaningful actions (issue closure) — see
 * issues/README.md §Mission Control protocol.
 */
import { readdirSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { MissionState, type MissionState as MissionStateT } from "../src/lib/mission/schema";
import { computeSnapshot, demoteOnRegression } from "../src/lib/mission/compute";

const ROOT = path.resolve(import.meta.dir, "..");
const STATE_PATH = path.join(ROOT, "mission/state.json");
const WITH_TESTS = process.argv.includes("--with-tests");
const now = () => new Date().toISOString();
const history: MissionStateT["history"] = [];
const warnings: string[] = [];

// 1 — load + validate
if (!existsSync(STATE_PATH)) {
  console.error(`[mission] FATAL: ${STATE_PATH} missing`);
  process.exit(1);
}
let state: MissionStateT;
try {
  state = MissionState.parse(JSON.parse(readFileSync(STATE_PATH, "utf8")));
} catch (err) {
  console.error("[mission] FATAL: state.json failed schema validation — fix the file, do not serve drift:", err);
  process.exit(1);
}

// 2 — tracker cross-check (folder presence; duplicates = pre-existing drift)
const TRACKER_FOLDERS = ["open", "in-progress", "closed"] as const;
const trackerIndex = new Map<string, string[]>();
for (const folder of TRACKER_FOLDERS) {
  const dir = path.join(ROOT, "issues", folder);
  if (!existsSync(dir)) continue;
  for (const file of readdirSync(dir)) {
    const m = /^(\d{3})-.*\.md$/.exec(file);
    if (!m) continue;
    const id = `ISSUE-${m[1]}`;
    trackerIndex.set(id, [...(trackerIndex.get(id) ?? []), folder]);
  }
}

const referencedIssues = new Set<string>();
for (const area of state.areas) {
  for (const m of area.milestones) if (m.issue) referencedIssues.add(m.issue);
}
for (const b of state.blockers) if (b.issue) referencedIssues.add(b.issue);
for (const r of state.risks ?? []) if (r.issue) referencedIssues.add(r.issue);
// Agent registry assignments may carry ISSUE-NNN refs — same truth rule.
const ISSUE_REF = /ISSUE-\d{3}/g;
for (const a of state.agents ?? []) {
  for (const asn of a.assignments) {
    for (const m of asn.matchAll(ISSUE_REF)) referencedIssues.add(m[0]);
  }
}

for (const id of referencedIssues) {
  const folders = trackerIndex.get(id);
  if (!folders || folders.length === 0) warnings.push(`${id} referenced by state but no tracker file found`);
}

// ISSUE-100 guard (no longer "pre-existing drift" — duplication is illegal): ANY
// issue number found in more than one tracker folder is flagged, referenced or not.
// The master index (issues/README.md) is the single source of truth for status.
for (const [id, folders] of trackerIndex) {
  const distinct = [...new Set(folders)];
  if (distinct.length > 1) {
    warnings.push(`${id} exists in ${distinct.join(" + ")} — tracker duplication drift (master index is truth; resolve before closing work)`);
  }
}

// 3 — evidence commit pins must exist AND be ancestors of HEAD (lineage integrity)
let commitChecked = 0;
const gitHead = Bun.spawnSync(["git", "-C", ROOT, "rev-parse", "--short", "HEAD"]).stdout.toString().trim();
for (const area of state.areas) {
  for (const m of area.milestones) {
    for (const ev of m.evidence) {
      if (!ev.commit) continue;
      commitChecked += 1;
      const probe = Bun.spawnSync(["git", "-C", ROOT, "cat-file", "-e", `${ev.commit}^{commit}`]);
      if (probe.exitCode !== 0) {
        warnings.push(`evidence ${ev.id} (${m.id}) pins missing commit ${ev.commit} — claim stale, demote manually`);
        continue;
      }
      const lineage = Bun.spawnSync(["git", "-C", ROOT, "merge-base", "--is-ancestor", ev.commit, "HEAD"]);
      if (lineage.exitCode !== 0) {
        warnings.push(`evidence ${ev.id} (${m.id}) pin ${ev.commit} is NOT an ancestor of HEAD — history rewrite? claim stale, demote manually`);
      }
    }
  }
}

// 4 — optional regression pass → verified-claim demotion loop + stamp advance
let demoted: string[] = [];
let stampAdvanced = false;
let run: ReturnType<typeof Bun.spawnSync> | undefined;
if (WITH_TESTS) {
  console.log("[mission] running regression suite (--with-tests)…");
  // Bun.spawnSync (not the $ shell tag — its quiet/noThrow chain API does not
  // compose the way the old code assumed, which crashed the regression pass).
  const run2 = Bun.spawnSync(["bun", "run", "test"], { cwd: ROOT, stdout: "pipe", stderr: "pipe" });
  run = run2;
  if (run2.exitCode !== 0) {
    const reason = "bun run test failed during reconcile";
    const r = demoteOnRegression(state, reason, now());
    state = r.state;
    demoted = r.demoted;
    history.push({
      at: now(),
      actor: "mission-reconcile",
      event: `Regression pass failed — ${demoted.length} verified milestone(s) demoted to implemented`,
      ref: "GATE-03",
    });
  } else {
    console.log("[mission] regression suite green — verified claims stand");
    // D28 stamp law: only a green full suite may advance the verification
    // stamp. A stamp behind HEAD is reported as drift by /api/mission.
    if (state.product.commit !== gitHead) {
      state.product.commit = gitHead;
      stampAdvanced = true;
      history.push({
        at: now(),
        actor: "mission-reconcile",
        event: `Verification stamp advanced to ${gitHead} (full suite green)`,
        ref: "D28",
      });
    }
  }
}

// 5 — write back (atomic: tmp + rename); stamp advanced only via the green pass above
if (warnings.length > 0) {
  console.log(`[mission] ${warnings.length} drift warning(s):`);
  for (const w of warnings) console.log(`  ! ${w}`);
}
const changed = warnings.length > 0 || demoted.length > 0 || stampAdvanced;
if (changed) {
  state.product.updatedAt = now();
  state.product.updatedBy = "mission-reconcile";
  state.history.push(...history);
  if (state.history.length > 200) state.history = state.history.slice(-200);
  // Trend telemetry (ISSUE-105): every write-back records the four dimensions
  // computed from the POST-change state — the next reconcile diffs against it.
  // Pure compute, honest values; test tallies recorded only when parseable.
  const snap = computeSnapshot(state, new Date());
  const point: NonNullable<MissionStateT["metrics"]> = [
    {
      at: now(),
      ...(gitHead ? { commit: gitHead } : {}),
      delivery: snap.summary.delivery.percent,
      verification: snap.summary.verification.percent,
      readiness: snap.summary.readiness.percent,
      evidenceConfidence: snap.summary.evidenceConfidence.percent,
      blockersOpen: snap.summary.blockers.total,
    },
  ];
  if (WITH_TESTS && run) {
    const out = `${run.stdout.toString()} ${run.stderr.toString()}`;
    // "Test Files  38 passed" precedes "Tests  371 passed" — anchor on the
    // Tests line so the point records TEST counts, not file counts.
    const passed = /Tests\s+(\d+)\s+passed/.exec(out) ?? /(\d+)\s+passed/.exec(out);
    const todo = /(\d+)\s+todo/.exec(out);
    if (passed) {
      point[0].testsPassed = Number(passed[1]);
      point[0].testsTotal = Number(passed[1]) + (todo ? Number(todo[1]) : 0);
    }
  }
  state.metrics = [...(state.metrics ?? []), ...point].slice(-60);
  const tmp = `${STATE_PATH}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(tmp, STATE_PATH);
  console.log(`[mission] state written back (${warnings.length} warnings, ${demoted.length} demotions, stamp ${stampAdvanced ? "→ " + gitHead : "unchanged"})`);
} else {
  console.log("[mission] state clean — no write needed");
}
console.log(`[mission] reconcile done: ${referencedIssues.size} issue refs, ${commitChecked} commit pins checked (lineage), stamp ${state.product.commit ?? "unset"}, ${demoted.length} demotions, ${warnings.length} warnings`);
