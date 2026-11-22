import type { AgentDTO } from "@/lib/types";

/**
 * Pure config diff between two agent configurations (ISSUE-124).
 *
 * Used by the version-history UI to render "what will change if I restore
 * version N" (from = live agent, to = published snapshot) and by the rollback
 * route as the no-op guard (empty diff = live config already matches the
 * target — nothing to restore, no version churn; the same law as the publish
 * route's GATE-1 fingerprint check).
 *
 * Client-safe on purpose: no server-only imports. Snapshots are parsed with
 * the same DTO shape (`toAgentDTO` minted them), so field access is defensive
 * anyway — a missing key degrades to `undefined`, which only ever shows up as
 * a diff against a set value.
 */

/** Config fields a rollback restores, in the order the diff displays them. */
const CONFIG_FIELDS = [
  "name",
  "description",
  "purpose",
  "defaultLanguage",
  "tone",
  "responseLength",
  "temperature",
  "model",
  "greeting",
  "instructions",
  "escalationRules",
  "allowedOrigins",
  "usageLimitMessages",
  "actions",
  "widgetConfig",
  "dataCapture",
  // ISSUE-127 C2: hours gate belongs in the version-history diff (a publish
  // that flips the away-responder on/off is an auditable config change).
  "businessHours",
] as const;

export type AgentConfigField = (typeof CONFIG_FIELDS)[number];

export interface AgentFieldDiff {
  field: AgentConfigField;
  /** Current (live) value. */
  from: unknown;
  /** Snapshot (restore target) value. */
  to: unknown;
}

/**
 * Deterministic JSON with recursively sorted keys — key order in a stored
 * snapshot must never register as a config change. Arrays keep their order
 * (semantic for `allowedOrigins` display and `customActions`).
 */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "undefined";
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(record[k])}`).join(",")}}`;
}

/** null / undefined / "" are all "unset" and compare equal to each other. */
function sameValue(a: unknown, b: unknown): boolean {
  const aUnset = a === null || a === undefined || a === "";
  const bUnset = b === null || b === undefined || b === "";
  if (aUnset || bUnset) return aUnset && bUnset;
  if (typeof a === "object" || typeof b === "object") return stableStringify(a) === stableStringify(b);
  return a === b;
}

/**
 * Fields that differ between two agent configs, in display order.
 * Identity, status, version and timestamps are NEVER part of the diff — a
 * rollback restores configuration, not operational state.
 */
export function diffAgentConfigs(current: AgentDTO, target: AgentDTO): AgentFieldDiff[] {
  const a = current as unknown as Record<string, unknown>;
  const b = target as unknown as Record<string, unknown>;
  const diffs: AgentFieldDiff[] = [];
  for (const field of CONFIG_FIELDS) {
    const from = a[field];
    const to = b[field];
    if (!sameValue(from, to)) diffs.push({ field, from, to });
  }
  return diffs;
}
