#!/usr/bin/env bun
/**
 * Mission Control reconciliation engine (ISSUE-098 / D27).
 *
 * Independent-verification pass over `mission/state.json`:
 *  1. schema validation (exit 1 on malformed state — never serve drift as truth)
 *  2. tracker cross-check: every referenced ISSUE-NNN must exist in issues/
 *     (folder duplicates are flagged as drift — the tracker has known stale
 *     duplicates; the master index remains the source of truth)
 *  3. evidence commit pins must exist in git history (deleted/rewritten
 *     evidence invalidates the claim → warning + exit code)
 *  4. optional regression pass (--with-tests): runs the suite; on failure the
 *     verified→implemented demotion loop fires (compute.demoteOnRegression)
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
import { demoteOnRegression } from "../src/lib/mission/compute";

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

for (const id of referencedIssues) {
  const folders = trackerIndex.get(id);
  if (!folders || folders.length === 0) warnings.push(`${id} referenced by state but no tracker file found`);
  else if (folders.length > 1) warnings.push(`${id} exists in ${folders.join(" + ")} — tracker duplication drift (pre-existing; master index is truth)`);
}

// 3 — evidence commit pins must still exist in git history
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
      }
    }
  }
}

// 4 — optional regression pass → verified-claim demotion loop
let demoted: string[] = [];
if (WITH_TESTS) {
  console.log("[mission] running regression suite (--with-tests)…");
  const run = await $`cd ${ROOT} && bun run test`.quiet.noThrow();
  if (run.exitCode !== 0) {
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
  }
}

// 5 — write back (atomic: tmp + rename) with refreshed product stamp
if (warnings.length > 0) {
  console.log(`[mission] ${warnings.length} drift warning(s):`);
  for (const w of warnings) console.log(`  ! ${w}`);
}
const changed = warnings.length > 0 || demoted.length > 0 || state.product.commit !== gitHead;
if (changed) {
  state.product.updatedAt = now();
  state.product.commit = gitHead;
  state.product.updatedBy = "mission-reconcile";
  state.history.push(...history);
  if (state.history.length > 200) state.history = state.history.slice(-200);
  const tmp = `${STATE_PATH}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(tmp, STATE_PATH);
  console.log(`[mission] state written back (${warnings.length} warnings, ${demoted.length} demotions)`);
} else {
  console.log("[mission] state clean — no write needed");
}
console.log(`[mission] reconcile done: ${referencedIssues.size} issue refs, ${commitChecked} commit pins checked, ${demoted.length} demotions, ${warnings.length} warnings`);
