import type { BillingPlan } from "@workspace/billing";

/**
 * Line item text, Arabic and English, written onto the invoice when it is
 * issued (a snapshot: later copy changes never alter an issued invoice).
 * Plain data rather than i18n lookups so the worker's settlement path does
 * not load the UI translation runtime; a unit test keeps the plan names in
 * step with the `billing` translations.
 */
export const PLAN_NAMES = {
  free: { ar: "مجانية", en: "Free" },
  premium: { ar: "مميزة", en: "Premium" },
  enterprise: { ar: "المؤسسات", en: "Enterprise" },
} as const satisfies Record<BillingPlan, { ar: string; en: string }>;

const INTERVALS = {
  day: { ar: "يومي", en: "daily" },
  week: { ar: "أسبوعي", en: "weekly" },
  month: { ar: "شهري", en: "monthly" },
  year: { ar: "سنوي", en: "yearly" },
} as const;

const isPlan = (id: string): id is BillingPlan => Object.hasOwn(PLAN_NAMES, id);
const isInterval = (id: string): id is keyof typeof INTERVALS =>
  Object.hasOwn(INTERVALS, id);

export const lineText = (
  planId: string | null,
  interval: string | null,
): { ar: string; en: string } => {
  const plan = planId && isPlan(planId) ? PLAN_NAMES[planId] : null;
  const period = interval && isInterval(interval) ? INTERVALS[interval] : null;
  const ar = plan ? `باقة واصل ${plan.ar}` : "واصل";
  const en = plan ? `Wasil ${plan.en} plan` : "Wasil";
  return period
    ? {
        ar: `اشتراك ${period.ar} في ${ar}`,
        en: `${en}, ${period.en} subscription`,
      }
    : { ar: plan ? ar : "اشتراك واصل", en: plan ? en : "Wasil subscription" };
};
