import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import { localized } from "../constants";
import { CURRENCY_AMOUNT } from "../helpers/currency";
import { watchPageHealth } from "../helpers/page-health";

const cases = [
  {
    locale: "en",
    h1: "Simple pricing in riyals",
    plans: ["Free", "Starter", "Growth"],
    cta: "Talk to us",
  },
  {
    locale: "ar",
    h1: "أسعار واضحة بالريال",
    plans: ["مجانية", "المبتدئة", "النمو"],
    cta: "تواصل معنا",
  },
] as const;

for (const { locale, h1, plans, cta } of cases) {
  test(`/${locale}/pricing shows the SAR plans, indexable, with JSON-LD`, async ({
    page,
  }) => {
    const health = watchPageHealth(page);
    await page.goto(localized(pathsConfig.marketing.pricing, locale));

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(h1);
    await expect(
      page.locator('meta[name="robots"][content*="noindex"]'),
    ).toHaveCount(0);

    const main = page.getByRole("main");
    for (const name of plans) {
      await expect(main.getByRole("heading", { level: 2, name })).toBeVisible();
    }
    // Paid checkout is not open: paid plans point to the contact page.
    await expect(main.getByRole("link", { name: cta })).toHaveCount(2);

    const text = await page.locator("body").innerText();
    expect(text).toMatch(CURRENCY_AMOUNT);
    for (const name of ["Premium", "Enterprise", "Bestseller"]) {
      expect(text).not.toContain(name);
    }

    const jsonLd = await page
      .locator('script[type="application/ld+json"]')
      .allTextContents();
    expect(jsonLd.join("\n")).toContain('"priceCurrency":"SAR"');

    await page.waitForLoadState("networkidle");
    expect(health.documentLoads()).toBe(1);
    expect(health.errors).toEqual([]);
  });
}

test("sitemap lists the pricing page", async ({ request }) => {
  const res = await request.get("/sitemap.xml");
  expect(res.ok()).toBe(true);
  expect(await res.text()).toContain("/pricing");
});
