import { describe, expect, it } from "vitest";
import { diffAgentConfigs } from "@/lib/agent-diff";
import type { AgentDTO } from "@/lib/types";

/**
 * ISSUE-124 — pins for the pure config diff that powers BOTH the version
 * history UI and the rollback route's no-op guard. The laws that matter:
 * identity/status/version/timestamps are never diffs; null/""/undefined are
 * all "unset"; JSON key order never registers as a change.
 */

function baseAgent(overrides: Partial<AgentDTO> = {}): AgentDTO {
  return {
    id: "a1",
    orgId: "o1",
    publicId: "pub1",
    name: "وكيل المتجر",
    description: null,
    purpose: "SUPPORT",
    status: "ACTIVE",
    defaultLanguage: "ar",
    tone: "SAUDI",
    responseLength: "BALANCED",
    greeting: "مرحبًا",
    instructions: "أجب بلطف",
    escalationRules: null,
    model: "auto",
    temperature: 0.4,
    dataCapture: {},
    actions: { captureLead: true },
    widgetConfig: { color: "#0ea5e9", position: "end" },
    allowedOrigins: ["example.com"],
    usageLimitMessages: null,
    // ISSUE-127 C2 — always-on default shape (business-hours gate).
    businessHours: { enabled: false, days: {} },
    version: 3,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    ...overrides,
  };
}

describe("diffAgentConfigs", () => {
  it("identical configs → empty diff", () => {
    expect(diffAgentConfigs(baseAgent(), baseAgent())).toEqual([]);
  });

  it("identity, status, version and timestamps are NEVER diffs", () => {
    const a = baseAgent();
    const b = baseAgent({
      id: "a2",
      orgId: "o2",
      publicId: "pub2",
      status: "PAUSED",
      version: 99,
      createdAt: "2020-01-01T00:00:00.000Z",
      updatedAt: "2030-01-01T00:00:00.000Z",
    });
    expect(diffAgentConfigs(a, b)).toEqual([]);
  });

  it("changed scalars surface with from/to values, in display order", () => {
    const a = baseAgent({ name: "قديم", temperature: 0.7, instructions: "قديم" });
    const b = baseAgent({ name: "جديد", temperature: 0.2, instructions: "جديد" });
    const diffs = diffAgentConfigs(a, b);
    expect(diffs.map((d) => d.field)).toEqual(["name", "temperature", "instructions"]);
    expect(diffs[0]).toMatchObject({ field: "name", from: "قديم", to: "جديد" });
    expect(diffs[1]).toMatchObject({ field: "temperature", from: 0.7, to: 0.2 });
  });

  it('null, undefined and "" all compare as unset (equal)', () => {
    const a = baseAgent({ greeting: "", escalationRules: null, description: undefined });
    const b = baseAgent({ greeting: null, escalationRules: undefined, description: null });
    expect(diffAgentConfigs(a, b)).toEqual([]);
    // …but a set value vs unset IS a diff.
    expect(diffAgentConfigs(baseAgent({ greeting: "مرحبًا" }), baseAgent({ greeting: null }))).toHaveLength(1);
  });

  it("JSON blob key order never registers as a change", () => {
    const a = baseAgent({ widgetConfig: { color: "#0ea5e9", position: "end" } });
    const b = baseAgent({ widgetConfig: { position: "end", color: "#0ea5e9" } });
    expect(diffAgentConfigs(a, b)).toEqual([]);
  });

  it("nested blob changes are detected", () => {
    const a = baseAgent({ actions: { captureLead: true } });
    const b = baseAgent({
      actions: { captureLead: true, customActions: [{ id: "x", name: "n", description: "d", method: "GET", url: "https://e.com/h", triggerKeywords: ["hi"] }] },
    });
    const diffs = diffAgentConfigs(a, b);
    expect(diffs).toHaveLength(1);
    expect(diffs[0].field).toBe("actions");
  });

  it("empty blob/array counts as unset vs a populated one", () => {
    const a = baseAgent({ allowedOrigins: [], dataCapture: {} });
    const b = baseAgent({ allowedOrigins: ["x.com"], dataCapture: { phone: true } });
    const diffs = diffAgentConfigs(a, b);
    expect(diffs.map((d) => d.field).sort()).toEqual(["allowedOrigins", "dataCapture"]);
  });

  it("missing snapshot keys degrade to unset, not crashes", () => {
    const a = baseAgent();
    const b = { ...baseAgent(), greeting: undefined, instructions: undefined, tone: undefined } as unknown as AgentDTO;
    const diffs = diffAgentConfigs(a, b);
    expect(diffs.map((d) => d.field)).toEqual(["tone", "greeting", "instructions"]);
  });
});
