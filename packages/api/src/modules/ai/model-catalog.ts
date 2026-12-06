import { BillingPlan } from "@workspace/billing";

import { aiConfig, modelPrice } from "./provider";

import type { AiConfig } from "./provider";

/**
 * Per-agent model choice (issue #102): the curated chat models an owner may
 * pick, the lowest plan that may pick each, and how many credits a reply
 * costs (its multiplier). Any other model name is refused.
 */
const CHAT_MODEL_CATALOG: Readonly<Record<string, BillingPlan>> = {
  "gpt-4.1-nano": BillingPlan.FREE,
  "gpt-4o-mini": BillingPlan.FREE,
  "gpt-4o": BillingPlan.PREMIUM,
};

const PLAN_RANK: Readonly<Record<BillingPlan, number>> = {
  [BillingPlan.FREE]: 0,
  [BillingPlan.PREMIUM]: 1,
  [BillingPlan.ENTERPRISE]: 2,
};

export interface ChatModelOption {
  model: string;
  creditMultiplier: number;
}

const planRank = (plan: string): number =>
  Object.hasOwn(PLAN_RANK, plan) ? PLAN_RANK[plan as BillingPlan] : 0;

/**
 * Credits one reply of `model` consumes: its price (input + output per 1M
 * tokens) against the platform model's, rounded up, at least 1. Unpriced
 * models count 1; no price is guessed.
 */
export function creditMultiplier(
  model: string,
  config: AiConfig = aiConfig,
): number {
  const price = modelPrice(model, config);
  const base = modelPrice(config.chatModel, config);
  if (!price || !base) return 1;
  const baseUsd = base.inputUsd + base.outputUsd;
  if (baseUsd <= 0) return 1;
  const ratio = (price.inputUsd + price.outputUsd) / baseUsd;
  // Cut float noise before rounding up (1.0000000002 is 1).
  return Math.max(1, Math.ceil(Number(ratio.toFixed(6))));
}

/**
 * Whether stored per-agent models are honoured at all: only on OpenAI
 * itself without a pinned platform model (see `resolveChatModel`).
 */
const storedModelsHonoured = (config: AiConfig) =>
  !config.chatModelPinned && !config.compatibleEndpoint;

/** The models the picker offers on `plan`, cheapest first. */
export function chatModelsForPlan(
  plan: string,
  config: AiConfig = aiConfig,
): ChatModelOption[] {
  const models = storedModelsHonoured(config)
    ? Object.entries(CHAT_MODEL_CATALOG)
        .filter(([, minPlan]) => planRank(plan) >= planRank(minPlan))
        .map(([model]) => model)
    : [config.chatModel];
  return models
    .map((model) => ({
      model,
      creditMultiplier: creditMultiplier(model, config),
    }))
    .sort((a, b) => a.creditMultiplier - b.creditMultiplier);
}

export function isChatModelAllowed(
  model: string,
  plan: string,
  config: AiConfig = aiConfig,
): boolean {
  return chatModelsForPlan(plan, config).some((m) => m.model === model);
}

/**
 * The model that answers when `model`'s provider call fails: the platform
 * model, unless it is the one that failed.
 */
export function fallbackChatModel(
  model: string,
  config: AiConfig = aiConfig,
): string | undefined {
  return model === config.chatModel ? undefined : config.chatModel;
}
