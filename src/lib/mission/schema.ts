import { z } from "zod";

/**
 * Mission Control persistent state schema (ISSUE-098 / ADR D27).
 *
 * Single source of truth for product-delivery state: `mission/state.json`
 * (repo-versioned — survives agent sessions and application restarts by
 * construction; deliberately NOT a runtime-DB model: engineering state is not
 * tenant data). Consumers:
 *  - `scripts/mission-reconcile.ts` (agents + periodic reconciliation)
 *  - `GET /api/mission` (validated read → computed snapshot, `compute.ts`)
 *  - `tests/unit/mission-*.test.ts` (status math is pinned)
 *
 * Status vocabulary (never conflate; "unknown" is never treated as passed):
 *  verified      — complete AND independently verified by passing evidence
 *  implemented   — implemented, evidence missing/stale/failing
 *  in-progress   — actively being worked
 *  blocked       — cannot proceed (see blockers[])
 *  not-started   — scheduled work
 *  unknown       — cannot be determined (audit gap)
 *  n-a           — does not apply (excluded from all scope math)
 */

export const MILESTONE_STATUSES = [
  "verified",
  "implemented",
  "in-progress",
  "blocked",
  "not-started",
  "unknown",
  "n-a",
] as const;
export const MilestoneStatus = z.enum(MILESTONE_STATUSES);
export type MilestoneStatus = z.infer<typeof MilestoneStatus>;

export const TASK_STATUSES = ["done", "in-progress", "blocked", "not-started", "unknown", "n-a"] as const;
export const TaskStatus = z.enum(TASK_STATUSES);
export type TaskStatus = z.infer<typeof TaskStatus>;

export const Evidence = z.object({
  id: z.string().min(1),
  /** What was checked (human-readable, specific — "vitest suite 300/302", not "tests"). */
  what: z.string().min(1),
  result: z.enum(["pass", "fail", "partial"]),
  /** ISO-8601 timestamp of the verification event. */
  at: z.string().min(8),
  /** Pinned commit — reconcile verifies it still exists in history. */
  commit: z.string().optional(),
  environment: z.enum(["sandbox", "ci", "production", "local"]).default("sandbox"),
  /** Pointer to the durable artifact: test file, issue file, ADR, doc, script. */
  ref: z.string().optional(),
});
export type Evidence = z.infer<typeof Evidence>;

export const Task = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  status: TaskStatus,
  evidenceIds: z.array(z.string()).default([]),
});
export type Task = z.infer<typeof Task>;

export const Milestone = z.object({
  id: z.string().min(1),
  objective: z.string().min(1),
  status: MilestoneStatus,
  /** Who is responsible: agent (autonomous), human, user (credentials/decisions), platform (sandbox/infra). */
  owner: z.enum(["agent", "human", "user", "platform"]),
  acceptanceCriteria: z.array(z.string()).default([]),
  tasks: z.array(Task).default([]),
  dependsOn: z.array(z.string()).default([]),
  evidence: z.array(Evidence).default([]),
  remainingWork: z.array(z.string()).default([]),
  blockerIds: z.array(z.string()).default([]),
  /** Owning tracker issue (ISSUE-NNN) — reconcile cross-checks its folder. */
  issue: z.string().optional(),
});
export type Milestone = z.infer<typeof Milestone>;

export const Area = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  applies: z.boolean().default(true),
  /** Required when applies=false — why this lifecycle area is excluded here. */
  rationale: z.string().optional(),
  milestones: z.array(Milestone).default([]),
});
export type Area = z.infer<typeof Area>;

export const Blocker = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  criticality: z.enum(["critical", "high", "medium", "low"]),
  /** Concrete business impact (what cannot ship / operate). */
  impact: z.string().min(1),
  blocksProduction: z.boolean().default(false),
  owner: z.enum(["platform", "user", "agent", "human"]),
  /** Recommended resolution — feeds the next-best-action engine. */
  resolution: z.string().min(1),
  status: z.enum(["open", "monitoring", "resolved"]).default("open"),
  dependsOn: z.array(z.string()).default([]),
  issue: z.string().optional(),
  /** Status-change history (ISSUE-099): each transition recorded, oldest first. */
  history: z
    .array(
      z.object({
        at: z.string().min(8),
        from: z.enum(["open", "monitoring", "resolved"]),
        to: z.enum(["open", "monitoring", "resolved"]),
        by: z.string().optional(),
        note: z.string().optional(),
      }),
    )
    .default([]),
});
export type Blocker = z.infer<typeof Blocker>;
export type BlockerHistoryEvent = z.infer<typeof Blocker>["history"][number];

export const Gate = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  mandatory: z.boolean().default(true),
  status: z.enum(["pass", "fail", "unverified"]),
  notes: z.string().optional(),
  evidenceIds: z.array(z.string()).default([]),
});
export type Gate = z.infer<typeof Gate>;

export const HistoryEvent = z.object({
  at: z.string().min(8),
  actor: z.string().min(1),
  event: z.string().min(1),
  ref: z.string().optional(),
});
export type HistoryEvent = z.infer<typeof HistoryEvent>;

/**
 * Human approval record (ISSUE-099 / D28) — release decisions are human-gated
 * by law (constitution §4); the record makes the sign-off machine-checkable:
 * `readyForRelease` stays false without an approved `release` subject entry.
 */
// ── Risk registry (task spec §8 — potential, NOT yet blocking) ──────────────
// A blocker is present harm; a risk is a credible future harm with a mitigation.
// The two vocabularies are deliberately separate — materializing a risk is an
// explicit transition (status → materialized), never a silent blocker clone.
export const RISK_CATEGORIES = [
  "architectural",
  "technical-debt",
  "security",
  "third-party",
  "data-migration",
  "breaking-change",
  "infrastructure",
  "performance",
  "cost",
  "operational",
  "legal",
] as const;
export const RiskCategory = z.enum(RISK_CATEGORIES);
export type RiskCategory = z.infer<typeof RiskCategory>;

export const RISK_STATUSES = ["open", "monitoring", "materialized", "closed"] as const;
export const RiskStatus = z.enum(RISK_STATUSES);
export type RiskStatus = z.infer<typeof RiskStatus>;

export const Risk = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  category: RiskCategory,
  probability: z.enum(["low", "medium", "high"]),
  impact: z.enum(["low", "medium", "high", "critical"]),
  /** If materialized this is expected to become a production blocker. */
  productionExposure: z.boolean().default(false),
  owner: z.enum(["platform", "user", "agent", "human"]),
  /** Concrete mitigation currently in place or planned — risks without one are findings. */
  mitigation: z.string().min(1),
  status: RiskStatus.default("open"),
  issue: z.string().optional(),
  history: z
    .array(
      z.object({
        at: z.string().min(8),
        from: RiskStatus,
        to: RiskStatus,
        by: z.string().optional(),
        note: z.string().optional(),
      }),
    )
    .default([]),
});
export type Risk = z.infer<typeof Risk>;

// ── Agent registry (task spec §9 — WHO executes, accountable) ────────────────
// Factual roster of the actors that touch mission state: humans, automations
// (scripts/CI), autonomous agents, and platform infrastructure. `unavailable`
// is a first-class status (e.g. a CI workflow with no runner) — absence of a
// working actor is information, never hidden.
export const AgentEntry = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(["human", "automation", "agent", "platform"]),
  status: z.enum(["active", "idle", "unavailable"]).default("active"),
  capabilities: z.array(z.string()).default([]),
  /** Current ownership: milestone ids (MS-NN), blockers (BLK-N), gates (GATE-NN). */
  assignments: z.array(z.string()).default([]),
  lastActiveAt: z.string().optional(),
  ref: z.string().optional(),
});
export type AgentEntry = z.infer<typeof AgentEntry>;

// ── Trend telemetry (task spec §14 — dimension history over time) ────────────
// One point per reconcile write-back (deterministic compute, no client math).
// Capped by the reconcile writer; UI renders deltas + sparklines from these.
export const MetricPoint = z.object({
  at: z.string().min(8),
  commit: z.string().optional(),
  delivery: z.number().min(0).max(100),
  verification: z.number().min(0).max(100),
  readiness: z.number().min(0).max(100),
  evidenceConfidence: z.number().min(0).max(100),
  blockersOpen: z.number().int().min(0).default(0),
  testsPassed: z.number().int().min(0).optional(),
  testsTotal: z.number().int().min(0).optional(),
});
export type MetricPoint = z.infer<typeof MetricPoint>;

export const Approval = z.object({
  id: z.string().min(1),
  subject: z.enum(["release", "gate", "breaking-change", "security"]),
  decision: z.enum(["approved", "rejected"]),
  /** Who signed (human name/role — never an agent). */
  by: z.string().min(1),
  at: z.string().min(8),
  ref: z.string().optional(),
  note: z.string().optional(),
});
export type Approval = z.infer<typeof Approval>;

export const MissionState = z.object({
  version: z.literal(1),
  product: z.object({
    name: z.string().min(1),
    updatedAt: z.string().min(8),
    updatedBy: z.string().min(1),
    commit: z.string().optional(),
  }),
  settings: z
    .object({
      /** Evidence older than this (days) counts stale at compute time. */
      staleDays: z.number().int().positive().default(45),
    })
    .default({ staleDays: 45 }),
  areas: z.array(Area).min(1),
  blockers: z.array(Blocker).default([]),
  gates: z.array(Gate).default([]),
  approvals: z.array(Approval).default([]),
  history: z.array(HistoryEvent).default([]),
  // ISSUE-105 extensions — OPTIONAL so every pre-existing state.json (and the
  // pinned baseline test) keeps validating unchanged; the reconcile writer
  // populates metrics, the registry/risks are seeded in-repo.
  risks: z.array(Risk).optional(),
  agents: z.array(AgentEntry).optional(),
  metrics: z.array(MetricPoint).optional(),
});
export type MissionState = z.infer<typeof MissionState>;

/** Computed snapshot returned by GET /api/mission (never trusted from the client). */
export interface DimensionScore {
  percent: number;
  /** i18n key for the qualitative label — localized in the UI layer. */
  labelKey: string;
}

export interface StatusCounts {
  verified: number;
  implemented: number;
  inProgress: number;
  blocked: number;
  notStarted: number;
  unknown: number;
  na: number;
}

export interface RankedBlocker extends Blocker {
  score: number;
}

export interface RankedRisk extends Risk {
  score: number;
}

export interface TrendView {
  /** Chronological (oldest → newest), capped — sparkline + delta source. */
  points: MetricPoint[];
  /** Current dimension minus the last recorded point (null before 2nd reconcile). */
  delta: {
    delivery: number;
    verification: number;
    readiness: number;
    evidenceConfidence: number;
  } | null;
}

export interface MilestoneView extends Milestone {
  /** Evidence freshness flags recomputed at request time. */
  staleEvidenceIds: string[];
  areaId: string;
  areaTitle: string;
}

/**
 * The three release conditions (D28 release law) — surfaced individually so
 * the UI can show WHY release is blocked instead of one opaque verdict.
 */
export interface ReleaseChecks {
  allGatesPass: boolean;
  noOpenProductionBlockers: boolean;
  releaseApproved: boolean;
}

/** Verification-stamp drift (D28): HEAD moved past the last fully-verified commit. */
export interface StampDrift {
  stampCommit?: string;
  headCommit?: string;
  behind: boolean;
}

export interface AreaView {
  id: string;
  title: string;
  applies: boolean;
  rationale?: string;
  counts: StatusCounts;
  milestones: MilestoneView[];
}

export interface NextAction {
  title: string;
  why: string;
  ref?: string;
  severity: "critical" | "high" | "medium" | "low";
}

export interface MissionSnapshot {
  product: MissionState["product"];
  computedAt: string;
  statusLineKey: "ready" | "blocked_critical" | "blocked" | "in_progress" | "early";
  readyForRelease: boolean;
  releaseChecks: ReleaseChecks;
  /** Latest release-subject approval (any decision) — null when none recorded. */
  releaseApproval: Pick<Approval, "id" | "decision" | "by" | "at"> | null;
  drift: StampDrift;
  summary: {
    delivery: DimensionScore;
    verification: DimensionScore;
    readiness: DimensionScore;
    evidenceConfidence: DimensionScore;
    counts: StatusCounts;
    blockers: { critical: number; high: number; medium: number; low: number; total: number; blocksProduction: number };
    /** Evidence health tallies (stale = age-expired, missing = no passing record). */
    evidence: { stale: number; missing: number };
  };
  nextAction: NextAction | null;
  blockers: RankedBlocker[];
  /** Non-closed risks, impact-ranked (spec §8). */
  risks: RankedRisk[];
  riskSummary: { total: number; open: number; monitoring: number; materialized: number; productionExposure: number };
  /** Agent registry — the accountable WHO for assignments (spec §9). */
  agents: AgentEntry[];
  trend: TrendView;
  areas: AreaView[];
  gates: Gate[];
  history: HistoryEvent[];
}
