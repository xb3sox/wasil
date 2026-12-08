import { describe, expect, it } from "vitest";

import {
  agentProceduresSchema,
  findUnavailableProcedureTools,
  normalizeProcedures,
  PROCEDURE_STEPS_MAX,
} from "./procedures";

const RETURNS = {
  name: " Return request ",
  trigger: "The customer wants to return an item",
  steps: [
    { instruction: "Ask for the order number", toolId: null },
    { instruction: "Look up the order", toolId: "tool_lookup" },
  ],
};

describe("agent procedures (issue #476)", () => {
  it("assigns an id to a new procedure and keeps an existing one", () => {
    const parsed = agentProceduresSchema.parse([
      RETURNS,
      { ...RETURNS, id: "proc_existing" },
    ]);
    const [created, kept] = normalizeProcedures(parsed);

    expect(created?.id).toMatch(/\S+/);
    expect(created?.name).toBe("Return request");
    expect(created?.steps).toEqual([
      { instruction: "Ask for the order number" },
      { instruction: "Look up the order", toolId: "tool_lookup" },
    ]);
    expect(kept?.id).toBe("proc_existing");
  });

  it("refuses duplicate ids, empty steps and too many steps", () => {
    expect(
      agentProceduresSchema.safeParse([
        { ...RETURNS, id: "a" },
        { ...RETURNS, id: "a" },
      ]).success,
    ).toBe(false);
    expect(
      agentProceduresSchema.safeParse([{ ...RETURNS, steps: [] }]).success,
    ).toBe(false);
    expect(
      agentProceduresSchema.safeParse([
        {
          ...RETURNS,
          steps: Array.from({ length: PROCEDURE_STEPS_MAX + 1 }, () => ({
            instruction: "Step",
          })),
        },
      ]).success,
    ).toBe(false);
    expect(
      agentProceduresSchema.safeParse([{ ...RETURNS, trigger: "  " }]).success,
    ).toBe(false);
  });

  it("names step tools that are not enabled on the agent", () => {
    const procedures = normalizeProcedures(
      agentProceduresSchema.parse([RETURNS]),
    );
    expect(
      findUnavailableProcedureTools(procedures, new Set(["tool_lookup"])),
    ).toEqual([]);
    expect(findUnavailableProcedureTools(procedures, new Set())).toEqual([
      "tool_lookup",
    ]);
  });
});
