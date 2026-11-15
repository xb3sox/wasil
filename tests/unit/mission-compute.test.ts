import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  computeDelivery,
  computeEvidenceConfidence,
  computeReadiness,
  computeVerification,
  computeSnapshot,
  demoteOnRegression,
  isEvidenceStale,
  pickNextAction,
  rankBlockers,
} from "@/lib/mission/compute";
import { MissionState, type Blocker, type Evidence, type Gate, type Milestone, type MissionState as MissionStateT } from "@/lib/mission/schema";

// ── fixtures ────────────────────────────────────────────────────────────────
const NOW = new Date("2026-11-15T12:00:00.000Z");
const FRESH = "2026-11-14T00:00:00.000Z";
const STALE = "2026-09-01T00:00:00.000Z"; // > 45 days before NOW

function ms(partial: Partial<Milestone> & { id: string }): Milestone {
  return {
    objective: partial.id,
    status: "not-started",
    owner: "agent",
    acceptanceCriteria: [],
    tasks: [],
    dependsOn: [],
    evidence: [],
    remainingWork: [],
    blockerIds: [],
    ...partial,
  };
}

// zod output types make .default() fields required — fixtures fill them.
function ev(partial: Partial<Evidence> & { id: string; result: "pass" | "fail" | "partial" }): Evidence {
  return { what: partial.id, at: FRESH, environment: "sandbox", ...partial };
}

function gate(partial: Partial<Gate> & { id: string; status: "pass" | "fail" | "unverified" }): Gate {
  return { name: partial.id, mandatory: true, evidenceIds: [], ...partial };
}

function area(id: string, milestones: Milestone[]): MissionStateT["areas"][number] {
  return { id, title: `Area ${id}`, applies: true, milestones };
}

const STATE: MissionStateT = {
  version: 1,
  product: { name: "Test", updatedAt: FRESH, updatedBy: "test" },
  settings: { staleDays: 45 },
  areas: [
    area("a1", [
      ms({ id: "M1", status: "verified", evidence: [ev({ id: "E1", result: "pass" })] }),
      ms({ id: "M2", status: "implemented" }),
      ms({ id: "M3", status: "in-progress" }),
      ms({ id: "M4", status: "blocked", blockerIds: ["B1"] }),
      ms({ id: "M5", status: "unknown" }),
      ms({ id: "M6", status: "n-a" }),
    ]),
    area("a2", [ms({ id: "M7", status: "not-started" })]),
  ],
  blockers: [],
  gates: [],
  history: [],
};

// ── schema ──────────────────────────────────────────────────────────────────
describe("mission schema", () => {
  it("accepts the baseline mission/state.json", () => {
    const raw = JSON.parse(readFileSync(path.join(process.cwd(), "mission/state.json"), "utf8"));
    const parsed = MissionState.parse(raw);
    expect(parsed.version).toBe(1);
    expect(parsed.areas.length).toBeGreaterThanOrEqual(10);
  });

  it("rejects an unknown milestone status (vocabulary is closed)", () => {
    const bad = { ...STATE, areas: [{ ...STATE.areas[0], milestones: [ms({ id: "M1", status: "passed" as never })] }] };
    expect(() => MissionState.parse(bad)).toThrow();
  });

  it("rejects a blocker with unknown criticality", () => {
    const bad = { ...STATE, blockers: [{ id: "B", title: "t", criticality: "cosmic", impact: "i", owner: "user", resolution: "r" }] };
    expect(() => MissionState.parse(bad as unknown as MissionStateT)).toThrow();
  });
});

// ── delivery ────────────────────────────────────────────────────────────────
describe("delivery math", () => {
  it("weights verified/implemented=1, in-progress=0.5, unknown/blocked/not-started=0 and excludes n-a", () => {
    // scope = 5 (M6 n-a excluded from numerator AND denominator): 1 + 1 + 0.5 = 2.5 → 50%
    expect(computeDelivery(STATE.areas[0].milestones).percent).toBe(50);
  });

  it("never counts unknown as progress", () => {
    const only = [ms({ id: "X", status: "unknown" })];
    expect(computeDelivery(only).percent).toBe(0);
  });

  it("full verified scope is 100", () => {
    const all = [ms({ id: "A", status: "verified" }), ms({ id: "B", status: "implemented" })];
    expect(computeDelivery(all).percent).toBe(100);
  });

  it("n-a only scope is 100 and labeled not applicable", () => {
    expect(computeDelivery([ms({ id: "N", status: "n-a" })]).labelKey).toBe("mission.labels.notApplicable");
  });
});

// ── verification ────────────────────────────────────────────────────────────
describe("verification math", () => {
  it("verified share of done work: 1 of 2 = 50%", () => {
    expect(computeVerification(STATE.areas[0].milestones).percent).toBe(50);
  });

  it("nothing done → 0 (not 100, never fake)", () => {
    expect(computeVerification([ms({ id: "X", status: "not-started" })]).percent).toBe(0);
  });
});

// ── readiness gates ─────────────────────────────────────────────────────────
describe("readiness gates", () => {
  const gates: Gate[] = [
    gate({ id: "G1", status: "pass" }),
    gate({ id: "G2", status: "unverified" }),
    gate({ id: "G3", status: "fail" }),
    gate({ id: "G4", mandatory: false, status: "fail" }),
  ];

  it("counts only mandatory gates; unverified/fail are not pass", () => {
    const r = computeReadiness(gates);
    expect(r.score.percent).toBe(33);
    expect(r.readyForRelease).toBe(false);
    expect(r.failingGates.map((g) => g.id)).toEqual(["G2", "G3"]);
  });

  it("release requires every mandatory gate to pass — unverified blocks release", () => {
    const almost = gates.filter((g) => g.id !== "G3");
    expect(computeReadiness(almost).readyForRelease).toBe(false);
    expect(computeReadiness([gate({ id: "G", status: "pass" })]).readyForRelease).toBe(true);
  });
});

// ── evidence confidence ─────────────────────────────────────────────────────
describe("evidence confidence", () => {
  it("counts only fresh passing evidence as backing", () => {
    const milestones = [
      ms({ id: "F", status: "verified", evidence: [ev({ id: "EF", result: "pass" })] }),
      ms({ id: "S", status: "verified", evidence: [ev({ id: "ES", result: "pass", at: STALE })] }),
      ms({ id: "N", status: "implemented", evidence: [] }),
    ];
    const r = computeEvidenceConfidence(milestones, NOW, 45);
    expect(r.score.percent).toBe(33);
    expect(r.staleCount).toBe(1);
    expect(r.missingCount).toBe(1);
  });

  it("failing evidence never backs a claim", () => {
    const milestones = [ms({ id: "F", status: "verified", evidence: [ev({ id: "EF", result: "fail" })] })];
    expect(computeEvidenceConfidence(milestones, NOW, 45).missingCount).toBe(1);
  });

  it("isEvidenceStale flags unparsable timestamps as stale (untrustworthy)", () => {
    expect(isEvidenceStale(ev({ id: "E", result: "pass", at: "not-a-date" }), NOW, 45)).toBe(true);
  });
});

// ── blockers ────────────────────────────────────────────────────────────────
describe("blocker ranking (impact, not date)", () => {
  const blockers: Blocker[] = [
    { id: "B-old-critical", title: "old critical", criticality: "critical", impact: "i", blocksProduction: false, owner: "user", resolution: "r", status: "open", dependsOn: [] },
    { id: "B-new-medium-prod", title: "new medium prod", criticality: "medium", impact: "i", blocksProduction: true, owner: "user", resolution: "r", status: "open", dependsOn: [] },
    { id: "B-high-prod", title: "high prod", criticality: "high", impact: "i", blocksProduction: true, owner: "user", resolution: "r", status: "open", dependsOn: [] },
    { id: "B-resolved", title: "resolved", criticality: "critical", impact: "i", blocksProduction: true, owner: "user", resolution: "r", status: "resolved", dependsOn: [] },
  ];

  it("ranks by criticality + production bonus, drops resolved", () => {
    const ranked = rankBlockers(blockers);
    expect(ranked.map((b) => b.id)).toEqual(["B-old-critical", "B-high-prod", "B-new-medium-prod"]);
    expect(ranked[0].score).toBe(100);
    expect(ranked[1].score).toBe(90);
    expect(ranked[2].score).toBe(60);
  });
});

// ── next action ─────────────────────────────────────────────────────────────
describe("next-best action priority chain", () => {
  it("critical blocker wins over everything", () => {
    const ranked = rankBlockers([{ id: "B1", title: "t", criticality: "critical", impact: "imp", blocksProduction: true, owner: "platform", resolution: "do this", status: "open", dependsOn: [] }]);
    const a = pickNextAction(STATE, ranked);
    expect(a?.severity).toBe("critical");
    expect(a?.title).toBe("do this");
  });

  it("failing mandatory gate surfaces when no critical blocker", () => {
    const s = { ...STATE, gates: [gate({ id: "G1", status: "fail", name: "Deploy" })] };
    const a = pickNextAction(s, []);
    expect(a?.severity).toBe("high");
    expect(a?.title).toContain("Deploy");
  });

  it("unverified mandatory gate is high severity (false-confidence guard)", () => {
    const s = { ...STATE, gates: [gate({ id: "G1", status: "unverified", name: "Perf" })] };
    expect(pickNextAction(s, [])?.title).toContain("Perf");
  });

  it("falls through to verification debt, then in-progress, then next work", () => {
    const debt = pickNextAction(STATE, []);
    expect(debt?.severity).toBe("medium");
    expect(debt?.title).toContain("verification");
    const ip = { ...STATE, areas: [area("a0", [ms({ id: "IP", status: "in-progress" })]), STATE.areas[1]] };
    expect(pickNextAction(ip, [])?.title).toContain("IP");
    const ns = { ...STATE, areas: [area("a0", [ms({ id: "NS", status: "not-started" })]), STATE.areas[1]] };
    expect(pickNextAction(ns, [])?.title).toContain("NS");
    expect(pickNextAction({ ...STATE, areas: [] }, [])).toBeNull();
  });
});

// ── regression reopen loop ──────────────────────────────────────────────────
describe("regression demotion", () => {
  it("demotes verified milestones and fails the suite gate, recording history", () => {
    const s: MissionStateT = {
      ...STATE,
      gates: [gate({ id: "GATE-03", status: "pass", name: "suite" })],
      areas: [
        area("a", [ms({ id: "V1", status: "verified" }), ms({ id: "I1", status: "implemented" })]),
      ],
      history: [],
    };
    const r = demoteOnRegression(s, "vitest: 2 failed", "2026-11-15T00:00:00.000Z");
    expect(r.demoted).toEqual(["V1"]);
    expect(r.state.areas[0].milestones[0].status).toBe("implemented");
    expect(r.state.gates[0].status).toBe("fail");
    expect(r.state.history[0].event).toContain("vitest: 2 failed");
    // untouched state is not mutated (pure function)
    expect(s.areas[0].milestones[0].status).toBe("verified");
  });
});

// ── full snapshot on the real baseline ──────────────────────────────────────
describe("baseline snapshot (mission/state.json)", () => {
  const raw = JSON.parse(readFileSync(path.join(process.cwd(), "mission/state.json"), "utf8")) as MissionStateT;
  const snap = computeSnapshot(MissionState.parse(raw), NOW);

  it("computes the audited dimensions exactly", () => {
    // Baseline audited values — pinned so drift is impossible to miss.
    // Mandatory gates: 01,02,03,04,08 pass; 05,07,09 unverified; 06,11 fail → 5/10.
    expect(snap.summary.readiness.percent).toBe(50); // 5/10 mandatory gates pass
    expect(snap.readyForRelease).toBe(false);
    expect(snap.summary.blockers.total).toBe(7);
    expect(snap.summary.blockers.blocksProduction).toBe(4);
    expect(snap.statusLineKey).toBe("blocked_critical");
  });

  it("next action is the platform publish blocker (BLK-1)", () => {
    expect(snap.nextAction?.severity).toBe("critical");
    expect(snap.nextAction?.ref).toBe("ISSUE-094");
  });

  it("top-ranked blocker is the critical platform hop regardless of ordering in file", () => {
    expect(snap.blockers[0].id).toBe("BLK-1");
  });

  it("n-a area contributes nothing to scope", () => {
    expect(snap.summary.counts.na).toBe(0); // native area has no milestones
    expect(snap.areas.find((a) => a.id === "native")?.applies).toBe(false);
  });

  it("history is newest-first and capped", () => {
    expect(snap.history.length).toBeLessThanOrEqual(20);
    expect(snap.history[0].at >= snap.history[snap.history.length - 1].at).toBe(true);
  });
});
