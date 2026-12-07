import { describe, expect, it } from "vitest";

import { getTranslation } from "@workspace/i18n/server";

import { lineText, PLAN_NAMES, variantLineText } from "../line-text";

describe("invoice line text", () => {
  it("uses the same plan names as the billing translations", async () => {
    for (const locale of ["ar", "en"] as const) {
      const { t } = await getTranslation({ locale, ns: "billing" });
      expect(PLAN_NAMES.free[locale]).toBe(t("plan.free.name"));
      expect(PLAN_NAMES.premium[locale]).toBe(t("plan.premium.name"));
      expect(PLAN_NAMES.enterprise[locale]).toBe(t("plan.enterprise.name"));
    }
  });

  it("describes recurring and one-time lines in both languages", () => {
    expect(lineText("premium", "month")).toEqual({
      ar: "اشتراك شهري في باقة واصل مميزة",
      en: "Wasil Premium plan, monthly subscription",
    });
    expect(lineText("enterprise", null)).toEqual({
      ar: "باقة واصل المؤسسات",
      en: "Wasil Enterprise plan",
    });
    expect(lineText(null, "fortnight")).toEqual({
      ar: "اشتراك واصل",
      en: "Wasil subscription",
    });
    expect(lineText("unknown", "year")).toEqual({
      ar: "اشتراك سنوي في واصل",
      en: "Wasil, yearly subscription",
    });
  });

  it("names a top-up pack as message credits, not a subscription", () => {
    expect(variantLineText("topup-1000", null)).toEqual({
      ar: "رصيد رسائل واصل",
      en: "Wasil message credits",
    });
    expect(
      variantLineText("core_premium_recurring_month_flat", "month"),
    ).toEqual(lineText("premium", "month"));
  });
});
