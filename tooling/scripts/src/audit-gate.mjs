// Dependency advisory gate (issue #32): runs `pnpm audit --prod --json` and fails only on
// HIGH or CRITICAL advisories that are not in audit-allowlist.json. Every allowlist entry
// needs a reason and an expiry date; an expired entry fails the gate again, so accepted
// risk cannot be forgotten. Lower severities are printed but never fail.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BLOCKING = new Set(["high", "critical"]);

/** Pure evaluation, unit-tested. `report` is the pnpm audit JSON, `now` a Date. */
export function evaluate(report, allowlist, now = new Date()) {
  // A registry error is also valid JSON; never treat a report without an advisories map as clean.
  if (
    !report ||
    typeof report.advisories !== "object" ||
    report.advisories === null
  ) {
    return {
      problems: ["pnpm audit returned no advisories map (registry error?)"],
      accepted: [],
      other: [],
    };
  }
  const advisories = Object.values(report?.advisories ?? {});
  const byGhsa = new Map(allowlist.map((e) => [e.ghsa, e]));
  const problems = [];
  const accepted = [];
  const other = [];

  for (const e of allowlist) {
    if (
      !e.ghsa ||
      !e.reason ||
      !e.expires ||
      Number.isNaN(Date.parse(e.expires))
    ) {
      problems.push(
        `allowlist entry ${JSON.stringify(e.ghsa ?? e)} needs ghsa, reason and a valid expires date`,
      );
    } else if (Date.parse(e.expires) < now.getTime()) {
      problems.push(
        `EXPIRED allowlist entry ${e.ghsa} (${e.expires}): upgrade and remove it, or re-justify with a new date`,
      );
    }
  }

  for (const a of advisories) {
    const label = `${a.github_advisory_id ?? a.id} ${a.severity} ${a.module_name} (${a.vulnerable_versions}, fixed in ${a.patched_versions}): ${a.title}`;
    if (!BLOCKING.has(a.severity)) {
      other.push(label);
      continue;
    }
    const entry = byGhsa.get(a.github_advisory_id);
    if (!entry) {
      problems.push(`NEW ${label}`);
    } else if (Date.parse(entry.expires) >= now.getTime()) {
      // (an expired entry is already reported by the allowlist loop above)
      accepted.push(label);
    }
  }
  return { problems, accepted, other };
}

function main() {
  const allowlist = JSON.parse(
    readFileSync(join(HERE, "../audit-allowlist.json"), "utf8"),
  ).advisories;
  const run = spawnSync("pnpm", ["audit", "--prod", "--json"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    shell: process.platform === "win32",
  });
  let report;
  try {
    report = JSON.parse(run.stdout);
  } catch {
    console.error(
      `pnpm audit produced no JSON (exit ${run.status}): ${run.stderr || run.stdout}`,
    );
    process.exit(2);
  }
  const { problems, accepted, other } = evaluate(report, allowlist);
  if (run.error) problems.push(`could not run pnpm: ${run.error.message}`);
  console.log(
    `audit: ${accepted.length} accepted high/critical, ${other.length} lower severity, ${problems.length} blocking`,
  );
  for (const l of other) console.log(`  info  ${l}`);
  for (const l of accepted) console.log(`  allow ${l}`);
  for (const l of problems) console.error(`::error::${l}`);
  process.exit(problems.length ? 1 : 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
