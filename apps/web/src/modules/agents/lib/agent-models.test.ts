import { describe, expect, it } from "vitest";

import { agentModelsSchema, answeringModel } from "./agent-models";

const freePlan = agentModelsSchema.parse({
  plan: "free",
  models: [
    { model: "gpt-4.1-nano", creditMultiplier: 1 },
    { model: "gpt-4o-mini", creditMultiplier: 1 },
  ],
  lockedModels: [{ model: "gpt-4o", creditMultiplier: 17 }],
  defaultModel: "gpt-4o-mini",
});

describe("answeringModel", () => {
  it("keeps a stored model the plan offers", () => {
    expect(answeringModel("gpt-4.1-nano", freePlan)).toEqual({
      model: "gpt-4.1-nano",
      replaced: false,
    });
  });

  it("shows the plan default when nothing is stored", () => {
    expect(answeringModel(undefined, freePlan)).toEqual({
      model: "gpt-4o-mini",
      replaced: false,
    });
  });

  it("shows the plan default for a model above the plan or off the catalog", () => {
    expect(answeringModel("gpt-4o", freePlan)).toEqual({
      model: "gpt-4o-mini",
      replaced: true,
    });
    expect(answeringModel("gpt-4-turbo", freePlan)).toEqual({
      model: "gpt-4o-mini",
      replaced: true,
    });
  });
});

describe("agentModelsSchema", () => {
  it("accepts an API without the picker extras", () => {
    const parsed = agentModelsSchema.parse({
      plan: "free",
      models: [{ model: "gpt-4o-mini", creditMultiplier: 1 }],
    });
    expect(parsed.lockedModels).toEqual([]);
    expect(answeringModel("gpt-4o", parsed).model).toBe("gpt-4o-mini");
  });
});
