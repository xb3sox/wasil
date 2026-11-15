import type {
  Area,
  Blocker,
  DimensionScore,
  Evidence,
  Gate,
  Milestone,
  MilestoneStatus,
  MissionSnapshot,
  MissionState,
  NextAction,
  RankedBlocker,
  StatusCounts,
} from "./schema";

/**
 * Mission Control compute engine (ISSUE-098 / D27) — PURE functions, pinned by
 * tests/unit/mission-compute.test.ts. Same input + same `now` ⇒ same snapshot.
 *
 * Laws encoded here (task §2 — the reason the engine exists):
 *  - never one misleading percentage (four independent dimensions)
 *  - "unknown" is never treated as passed (counts as 0 everywhere)
 *  - n-a is excluded from scope math entirely
 *  - stale evidence demotes confidence, never inflates it
 *  - a product is NOT production-ready while any mandatory gate is
 *    unverified/failed or any blocksProduction blocker is open
 */

const CRITICALITY_WEIGHT: Record<Blocker["criticality"], number> = {
  critical: 100,
  high: 50,
  medium: 20,
  low: 5,
};
const PRODUCTION_BLOCK_BONUS = 40;

export const MS_WEIGHT: Record<MilestoneStatus, number> = {
  verified: 1,
  implemented: 1,
  "in-progress": 0.5,
  blocked: 0,
  "not-started": 0,
  unknown: 0,
  "n-a": 0, // excluded from scope anyway
};

export function emptyCounts(): StatusCounts {
  return { verified: 0, implemented: 0, inProgress: 0, blocked: 0, notStarted: 0, unknown: 0, na: 0 };
}

export function countStatus(status: MilestoneStatus, counts: StatusCounts): void {
  switch (status) {
    case "verified": counts.verified += 1; break;
    case "implemented": counts.implemented += 1; break;
    case "in-progress": counts.inProgress += 1; break;
    case "blocked": counts.blocked += 1; break;
    case "not-started": counts.notStarted += 1; break;
    case "unknown": counts.unknown += 1; break;
    case "n-a": counts.na += 1; break;
  }
}

export function isEvidenceStale(ev: Evidence, now: Date, staleDays: number): boolean {
  const at = new Date(ev.at);
  if (Number.isNaN(at.getTime())) return true; // unparsable timestamp = untrustworthy
  const ageDays = (now.getTime() - at.getTime()) / 86_400_000;
  return ageDays > staleDays;
}

/** Delivery: share of in-scope milestone weight that is complete (verified+implemented=1, in-progress=0.5). */
export function computeDelivery(milestones: Milestone[]): DimensionScore {
  const scope = milestones.filter((m) => m.status !== "n-a");
  if (scope.length === 0) return { percent: 100, labelKey: "mission.labels.notApplicable" };
  const weight = scope.reduce((acc, m) => acc + MS_WEIGHT[m.status], 0);
  const percent = Math.round((weight / scope.length) * 100);
  return { percent, labelKey: deliveryLabel(percent) };
}

function deliveryLabel(percent: number): string {
  if (percent >= 100) return "mission.labels.deliveryComplete";
  if (percent >= 80) return "mission.labels.deliveryLate";
  if (percent >= 40) return "mission.labels.deliveryMid";
  return "mission.labels.deliveryEarly";
}

/** Verification: of everything claimed done, how much is independently verified. */
export function computeVerification(milestones: Milestone[]): DimensionScore {
  const done = milestones.filter((m) => m.status === "verified" || m.status === "implemented");
  if (done.length === 0) return { percent: 0, labelKey: "mission.labels.nothingDone" };
  const verified = done.filter((m) => m.status === "verified").length;
  const percent = Math.round((verified / done.length) * 100);
  return { percent, labelKey: verificationLabel(percent) };
}

function verificationLabel(percent: number): string {
  if (percent >= 90) return "mission.labels.verificationStrong";
  if (percent >= 60) return "mission.labels.verificationFair";
  return "mission.labels.verificationWeak";
}

/** Readiness: share of mandatory gates passing. Release requires ALL mandatory gates to pass. */
export function computeReadiness(gates: Gate[]): { score: DimensionScore; readyForRelease: boolean; failingGates: Gate[] } {
  const mandatory = gates.filter((g) => g.mandatory);
  if (mandatory.length === 0) return { score: { percent: 0, labelKey: "mission.labels.noGates" }, readyForRelease: false, failingGates: [] };
  const passing = mandatory.filter((g) => g.status === "pass").length;
  const percent = Math.round((passing / mandatory.length) * 100);
  const failingGates = mandatory.filter((g) => g.status !== "pass");
  const readyForRelease = failingGates.length === 0;
  return { score: { percent, labelKey: readinessLabel(percent, readyForRelease) }, readyForRelease, failingGates };
}

function readinessLabel(percent: number, ready: boolean): string {
  if (ready) return "mission.labels.ready";
  if (percent >= 70) return "mission.labels.readinessNear";
  if (percent >= 40) return "mission.labels.readinessMid";
  return "mission.labels.readinessEarly";
}

/** Evidence confidence: share of in-scope milestones whose claim is backed by ≥1 passing, fresh evidence record. */
export function computeEvidenceConfidence(milestones: Milestone[], now: Date, staleDays: number): { score: DimensionScore; staleCount: number; missingCount: number } {
  const scope = milestones.filter((m) => m.status !== "n-a");
  if (scope.length === 0) return { score: { percent: 100, labelKey: "mission.labels.notApplicable" }, staleCount: 0, missingCount: 0 };
  let backed = 0;
  let staleCount = 0;
  let missingCount = 0;
  for (const m of scope) {
    const passing = m.evidence.filter((e) => e.result === "pass");
    if (passing.length === 0) {
      missingCount += 1;
      continue;
    }
    const fresh = passing.filter((e) => !isEvidenceStale(e, now, staleDays));
    if (fresh.length === 0) staleCount += 1;
    else backed += 1;
  }
  const percent = Math.round((backed / scope.length) * 100);
  return { score: { percent, labelKey: confidenceLabel(percent) }, staleCount, missingCount };
}

function confidenceLabel(percent: number): string {
  if (percent >= 80) return "mission.labels.confidenceHigh";
  if (percent >= 50) return "mission.labels.confidenceMedium";
  return "mission.labels.confidenceLow";
}

export function rankBlockers(blockers: Blocker[]): RankedBlocker[] {
  return blockers
    .filter((b) => b.status !== "resolved")
    .map((b) => ({
      ...b,
      // impact-ranked, NOT date-ranked (task §5): criticality + production-block
      // bonus − small penalty per unresolved dependency (unblock order matters).
      score: CRITICALITY_WEIGHT[b.criticality] + (b.blocksProduction ? PRODUCTION_BLOCK_BONUS : 0) - b.dependsOn.length * 2,
    }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

/**
 * Next-best action (deterministic, human-overridable via a pinned action in
 * state if ever needed): production blockers first (top-ranked), then failing
 * mandatory gates, then unverified gates (verification debt), then nearest
 * unfinished work. One action — never a list (task §5).
 */
export function pickNextAction(state: MissionState, blockers: RankedBlocker[]): NextAction | null {
  const top = blockers[0];
  if (top && top.criticality === "critical") {
    return { title: top.resolution, why: top.impact, ref: top.issue, severity: "critical" };
  }
  const failingGate = state.gates.find((g) => g.mandatory && g.status === "fail");
  if (failingGate) {
    const blockerForGate = blockers.find((b) => b.blocksProduction);
    return {
      title: blockerForGate ? blockerForGate.resolution : `Remediate failed gate: ${failingGate.name}`,
      why: failingGate.notes ?? "A mandatory release gate is failing — release is blocked by precedence law (constitution §4).",
      ref: failingGate.id,
      severity: "high",
    };
  }
  const unverifiedGate = state.gates.find((g) => g.mandatory && g.status === "unverified");
  if (unverifiedGate) {
    return {
      title: `Verify mandatory gate: ${unverifiedGate.name}`,
      why: unverifiedGate.notes ?? "Unverified gates create false confidence — produce evidence or record the gap honestly.",
      ref: unverifiedGate.id,
      severity: "high",
    };
  }
  // Verification debt: largest cluster of implemented-but-unverified work first.
  const debt = state.areas
    .flatMap((a) => a.milestones.map((m) => ({ m, area: a })))
    .filter(({ m }) => m.status === "implemented")
    .sort((a, b) => a.area.id.localeCompare(b.area.id))[0];
  if (debt) {
    return {
      title: `Produce independent verification for: ${debt.m.objective}`,
      why: `Implemented but unverified (${debt.area.title}) — verification, not implementation, is the current bottleneck.`,
      ref: debt.m.issue,
      severity: "medium",
    };
  }
  const inProgress = state.areas
    .flatMap((a) => a.milestones.map((m) => ({ m, area: a })))
    .find(({ m }) => m.status === "in-progress");
  if (inProgress) {
    return { title: `Continue: ${inProgress.m.objective}`, why: inProgress.m.remainingWork.join(" · ") || "Active work in progress.", ref: inProgress.m.issue, severity: "medium" };
  }
  const next = state.areas
    .flatMap((a) => a.milestones.map((m) => ({ m, area: a })))
    .find(({ m }) => m.status === "not-started");
  if (next) {
    return { title: `Start: ${next.m.objective}`, why: next.m.acceptanceCriteria.join(" · ") || "Scheduled work.", ref: next.m.issue, severity: "low" };
  }
  return null;
}

function statusLine(ready: boolean, blockers: RankedBlocker[], delivery: number): MissionSnapshot["statusLineKey"] {
  if (ready) return "ready";
  if (blockers.some((b) => b.criticality === "critical")) return "blocked_critical";
  if (blockers.length > 0) return "blocked";
  return delivery >= 50 ? "in_progress" : "early";
}

/** Full snapshot — the exact shape GET /api/mission returns. */
export function computeSnapshot(state: MissionState, now: Date = new Date()): MissionSnapshot {
  const staleDays = state.settings.staleDays;
  const allMilestones: Array<Milestone & { area: Area }> = state.areas.flatMap((a) => a.milestones.map((m) => ({ ...m, area: a })));

  const delivery = computeDelivery(allMilestones);
  const verification = computeVerification(allMilestones);
  const readiness = computeReadiness(state.gates);
  const evidence = computeEvidenceConfidence(allMilestones, now, staleDays);
  const blockers = rankBlockers(state.blockers);

  const counts = emptyCounts();
  for (const m of allMilestones) countStatus(m.status, counts);

  const blockerTally = { critical: 0, high: 0, medium: 0, low: 0, total: 0, blocksProduction: 0 };
  for (const b of blockers) {
    blockerTally[b.criticality] += 1;
    blockerTally.total += 1;
    if (b.blocksProduction) blockerTally.blocksProduction += 1;
  }

  const areas = state.areas.map((a) => {
    const areaCounts = emptyCounts();
    for (const m of a.milestones) countStatus(m.status, areaCounts);
    return {
      id: a.id,
      title: a.title,
      applies: a.applies,
      rationale: a.rationale,
      counts: areaCounts,
      milestones: a.milestones.map((m) => ({
        ...m,
        staleEvidenceIds: m.evidence.filter((e) => isEvidenceStale(e, now, staleDays)).map((e) => e.id),
        areaId: a.id,
        areaTitle: a.title,
      })),
    };
  });

  return {
    product: state.product,
    computedAt: now.toISOString(),
    statusLineKey: statusLine(readiness.readyForRelease, blockers, delivery.percent),
    readyForRelease: readiness.readyForRelease,
    summary: {
      delivery,
      verification,
      readiness: readiness.score,
      evidenceConfidence: evidence.score,
      counts,
      blockers: blockerTally,
    },
    nextAction: pickNextAction(state, blockers),
    blockers,
    areas,
    gates: state.gates,
    history: [...state.history].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20),
  };
}

/**
 * Regression reopen loop (pure core used by scripts/mission-reconcile.ts):
 * when the regression suite fails, previously-verified milestones lose their
 * "verified" claim (demoted to "implemented") and a history event records the
 * demotion — previously verified functionality breaking must never keep
 * reporting as verified (task §5).
 */
export function demoteOnRegression(state: MissionState, reason: string, at: string): { state: MissionState; demoted: string[] } {
  const demoted: string[] = [];
  const areas = state.areas.map((area) => ({
    ...area,
    milestones: area.milestones.map((m) => {
      if (m.status !== "verified") return m;
      demoted.push(m.id);
      return { ...m, status: "implemented" as const };
    }),
  }));
  const gates = state.gates.map((g) =>
    g.id === "GATE-03" && g.status === "pass" ? { ...g, status: "fail" as const, notes: `${g.notes ?? ""} | regression: ${reason}`.trim() } : g,
  );
  return {
    state: { ...state, areas, gates, history: [...state.history, { at, actor: "mission-reconcile", event: `Regression detected — verified milestones demoted: ${demoted.join(", ") || "none"}. ${reason}` }] },
    demoted,
  };
}
