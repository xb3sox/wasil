import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import { localized } from "../constants";
import { CURRENCY_AMOUNT } from "../helpers/currency";
import { watchPageHealth } from "../helpers/page-health";

const cases = [
  {
    locale: "en",
    h1: "Plans and prices aren't final yet",
    cta: "Try it on your website",
  },
  { locale: "ar", h1: "الخطط والأسعار لم تُعتمد بعد", cta: "جرّبه على موقعك" },
] as const;

for (const { locale, h1, cta } of cases) {
  test(`/${locale}/pricing announces no plans and shows no amounts`, async ({
    page,
  }) => {
    const health = watchPageHealth(page);
    await page.goto(localized(pathsConfig.marketing.pricing, locale));

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(h1);
    await expect(
      page.getByRole("main").getByRole("link", { name: cta, exact: true }),
    ).toHaveAttribute("href", localized(pathsConfig.auth.register, locale));
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );

    const text = await page.locator("body").innerText();
    expect(text).not.toMatch(CURRENCY_AMOUNT);
    for (const name of ["Premium", "Enterprise", "Bestseller"]) {
      expect(text).not.toContain(name);
    }

    await page.waitForLoadState("networkidle");
    expect(health.documentLoads()).toBe(1);
    expect(health.errors).toEqual([]);
  });
}

test("sitemap does not list the pricing page", async ({ request }) => {
  const res = await request.get("/sitemap.xml");
  expect(res.ok()).toBe(true);
  expect(await res.text()).not.toContain("/pricing");
});
