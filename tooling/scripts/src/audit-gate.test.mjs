import assert from "node:assert/strict";
import { test } from "node:test";

import { evaluate } from "./audit-gate.mjs";

const adv = (ghsa, severity) => ({
  github_advisory_id: ghsa,
  severity,
  module_name: "pkg",
  vulnerable_versions: "<2",
  patched_versions: ">=2",
  title: "t",
});
const report = (...a) => ({
  advisories: Object.fromEntries(a.map((x, i) => [i, x])),
});
const entry = (ghsa, expires = "2030-01-01") => ({
  ghsa,
  reason: "baseline",
  expires,
});
const now = new Date("2026-12-01");

await test("a JSON error payload without an advisories map is not a clean report", () => {
  for (const bad of [
    { error: { code: "ERR_PNPM_AUDIT_BAD_RESPONSE" } },
    {},
    null,
    { advisories: null },
  ]) {
    assert.equal(evaluate(bad, [], now).problems.length, 1);
  }
  assert.equal(evaluate({ advisories: {} }, [], now).problems.length, 0);
});

await test("a new high advisory blocks", () => {
  const r = evaluate(report(adv("GHSA-a", "high")), [], now);
  assert.equal(r.problems.length, 1);
});

await test("a new critical advisory blocks", () => {
  assert.equal(
    evaluate(report(adv("GHSA-a", "critical")), [], now).problems.length,
    1,
  );
});

await test("moderate and low never block", () => {
  const r = evaluate(
    report(adv("GHSA-a", "moderate"), adv("GHSA-b", "low")),
    [],
    now,
  );
  assert.equal(r.problems.length, 0);
  assert.equal(r.other.length, 2);
});

await test("an allowlisted high advisory is accepted", () => {
  const r = evaluate(report(adv("GHSA-a", "high")), [entry("GHSA-a")], now);
  assert.deepEqual([r.problems.length, r.accepted.length], [0, 1]);
});

await test("an expired allowlist entry blocks again", () => {
  const r = evaluate(
    report(adv("GHSA-a", "high")),
    [entry("GHSA-a", "2026-11-01")],
    now,
  );
  assert.equal(r.problems.length, 1);
  assert.match(r.problems[0], /EXPIRED/);
});

await test("an expired entry fails even when the report is empty", () => {
  const r = evaluate({ advisories: {} }, [entry("GHSA-a", "2026-11-01")], now);
  assert.equal(r.problems.length, 1);
  assert.match(r.problems[0], /EXPIRED/);
});

await test("an allowlist entry without reason or expiry is rejected", () => {
  const r = evaluate(report(), [{ ghsa: "GHSA-a" }], now);
  assert.equal(r.problems.length, 1);
});
