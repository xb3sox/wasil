/**
 * Issue #102: per-agent model choice. The curated list a plan may pick
 * from, the credit multiplier of each model and the fallback model.
 */
import { describe, expect, it, vi } from "vitest";

import { BillingPlan } from "@workspace/billing";
import { logger } from "@workspace/shared/logger";

import {
  agentChatModel,
  chatModelsForPlan,
  creditMultiplier,
  fallbackChatModel,
  isChatModelAllowed,
  lockedChatModelsForPlan,
  planDefaultChatModel,
} from "../modules/ai/model-catalog";
import { resolveAiConfig } from "../modules/ai/provider";

const openai = resolveAiConfig({ OPENAI_API_KEY: "k" });

describe("creditMultiplier", () => {
  it("is 1 for the platform model and models no dearer than it", () => {
    expect(creditMultiplier("gpt-4o-mini", openai)).toBe(1);
    expect(creditMultiplier("gpt-4.1-nano", openai)).toBe(1);
  });

  it("weights a larger model by its price against the platform model", () => {
    // (2.5 + 10) / (0.15 + 0.6) = 16.67, rounded up.
    expect(creditMultiplier("gpt-4o", openai)).toBe(17);
  });

  it("uses operator prices and never goes below 1", () => {
    const config = resolveAiConfig({
      OPENAI_API_KEY: "k",
      AI_MODEL_PRICES: "big=1.5/6,free=0/0",
    });
    expect(creditMultiplier("big", config)).toBe(10);
    expect(creditMultiplier("free", config)).toBe(1);
  });

  it("is 1 for an unpriced model (never guessed)", () => {
    expect(creditMultiplier("mystery-model", openai)).toBe(1);
  });
});

describe("plan model picker", () => {
  it("limits the free plan to the small models", () => {
    const free = chatModelsForPlan(BillingPlan.FREE, openai).map(
      (m) => m.model,
    );
    expect(free).toContain("gpt-4o-mini");
    expect(free).not.toContain("gpt-4o");
    expect(isChatModelAllowed("gpt-4o", BillingPlan.FREE, openai)).toBe(false);
  });

  it("opens larger models to paid plans, with their multiplier", () => {
    for (const plan of [BillingPlan.PREMIUM, BillingPlan.ENTERPRISE]) {
      expect(isChatModelAllowed("gpt-4o", plan, openai)).toBe(true);
    }
    const premium = chatModelsForPlan(BillingPlan.PREMIUM, openai);
    expect(premium.find((m) => m.model === "gpt-4o")?.creditMultiplier).toBe(
      17,
    );
  });

  it("rejects models outside the curated list on every plan", () => {
    expect(isChatModelAllowed("o1-pro", BillingPlan.ENTERPRISE, openai)).toBe(
      false,
    );
  });

  it("offers only the platform model when it is pinned or not OpenAI", () => {
    const pinned = resolveAiConfig({
      OPENAI_API_KEY: "k",
      AI_CHAT_MODEL: "gpt-4.1-nano",
    });
    expect(
      chatModelsForPlan(BillingPlan.ENTERPRISE, pinned).map((m) => m.model),
    ).toEqual(["gpt-4.1-nano"]);
    const local = resolveAiConfig({
      OPENAI_API_KEY: "k",
      AI_BASE_URL: "http://localhost:11434/v1",
      AI_CHAT_MODEL: "qwen3:4b",
    });
    expect(isChatModelAllowed("qwen3:4b", BillingPlan.FREE, local)).toBe(true);
    expect(isChatModelAllowed("gpt-4o", BillingPlan.ENTERPRISE, local)).toBe(
      false,
    );
  });
});

describe("picker extras (issue #416)", () => {
  it("lists the catalog models above the plan, which the picker locks", () => {
    const locked = lockedChatModelsForPlan(BillingPlan.FREE, openai);
    expect(locked).toEqual([{ model: "gpt-4o", creditMultiplier: 17 }]);
    expect(lockedChatModelsForPlan(BillingPlan.PREMIUM, openai)).toEqual([]);
  });

  it("locks nothing when only the platform model is offered", () => {
    const pinned = resolveAiConfig({
      OPENAI_API_KEY: "k",
      AI_CHAT_MODEL: "gpt-4.1-nano",
    });
    expect(lockedChatModelsForPlan(BillingPlan.FREE, pinned)).toEqual([]);
  });

  it("names the plan default: the model an off-plan stored model gets", () => {
    expect(planDefaultChatModel(BillingPlan.FREE, openai)).toBe("gpt-4o-mini");
    expect(planDefaultChatModel(BillingPlan.FREE, openai)).toBe(
      agentChatModel("gpt-4o", BillingPlan.FREE, openai),
    );
  });
});

describe("fallbackChatModel", () => {
  it("falls back to the platform model when another model answers", () => {
    expect(fallbackChatModel("gpt-4o", openai)).toBe("gpt-4o-mini");
  });

  it("has no fallback when the platform model already answers", () => {
    expect(fallbackChatModel("gpt-4o-mini", openai)).toBeUndefined();
  });
});

describe("agentChatModel", () => {
  it("keeps a stored model the plan allows", () => {
    expect(agentChatModel("gpt-4o", BillingPlan.PREMIUM, openai)).toBe(
      "gpt-4o",
    );
    expect(agentChatModel(undefined, BillingPlan.FREE, openai)).toBe(
      "gpt-4o-mini",
    );
  });

  it("gives a model outside the catalog or plan the plan default, with a warning", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    expect(agentChatModel("gpt-4.1", BillingPlan.ENTERPRISE, openai)).toBe(
      "gpt-4o-mini",
    );
    expect(agentChatModel("gpt-4o", BillingPlan.FREE, openai)).toBe(
      "gpt-4o-mini",
    );
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ storedModel: "gpt-4.1", model: "gpt-4o-mini" }),
      expect.any(String),
    );
    warn.mockRestore();
  });

  it("treats an unknown plan as the free plan (no silent upgrade)", () => {
    expect(agentChatModel("gpt-4o", undefined, openai)).toBe("gpt-4o-mini");
  });

  it("lets the pinned platform model answer without a warning", () => {
    const pinned = resolveAiConfig({
      OPENAI_API_KEY: "k",
      AI_CHAT_MODEL: "gpt-4.1-nano",
    });
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    expect(agentChatModel("gpt-4o", BillingPlan.FREE, pinned)).toBe(
      "gpt-4.1-nano",
    );
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
