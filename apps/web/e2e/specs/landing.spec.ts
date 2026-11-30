import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import { localized } from "../constants";
import { watchPageHealth } from "../helpers/page-health";

const cases = [
  {
    locale: "ar",
    dir: "rtl",
    h1: "عملاؤك يسألون، وواصل يجيب بالعربية",
    cta: "أنشئ وكيلك",
    faq: "هل يعمل على واتساب؟",
    answer: "ليس بعد.",
  },
  {
    locale: "en",
    dir: "ltr",
    h1: "Your customers ask. Wasil answers in Arabic.",
    cta: "Create your agent",
    faq: "Does it work on WhatsApp?",
    answer: "Not yet.",
  },
] as const;

for (const { locale, dir, h1, cta, faq, answer } of cases) {
  // Own test without the shared beforeEach: the watcher must see the first
  // document load of a fresh context.
  test(`signed out: /${locale} landing hydrates without errors or reloads`, async ({
    page,
  }) => {
    const health = watchPageHealth(page);
    await page.goto(localized(pathsConfig.index, locale));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(h1);
    await page.waitForLoadState("networkidle");
    expect(health.documentLoads()).toBe(1);
    expect(health.errors).toEqual([]);
  });

  test.describe(`landing page (${locale})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(localized(pathsConfig.index, locale));
    });

    test("renders the localized hero with a sign-up CTA", async ({ page }) => {
      await expect(page.locator("html")).toHaveAttribute("dir", dir);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);

      const heading = page.getByRole("heading", { level: 1 });
      await expect(heading).toHaveCount(1);
      await expect(heading).toHaveText(h1);

      const hero = page.getByRole("region", { name: h1 });
      const primary = hero.getByRole("link", { name: cta, exact: true });
      await expect(primary).toHaveAttribute(
        "href",
        localized(pathsConfig.auth.register, locale),
      );

      await primary.click();
      await expect(page).toHaveURL(
        new RegExp(`${localized(pathsConfig.auth.register, locale)}$`),
      );
    });

    test("FAQ answers open and close from the keyboard", async ({ page }) => {
      const question = page.getByRole("button", { name: faq });
      const answerText = page.getByText(answer, { exact: false });

      await expect(question).toHaveAttribute("aria-expanded", "false");
      await expect(answerText).toBeHidden();

      await question.focus();
      await page.keyboard.press("Enter");
      await expect(question).toHaveAttribute("aria-expanded", "true");
      await expect(answerText).toBeVisible();

      await page.keyboard.press("Enter");
      await expect(question).toHaveAttribute("aria-expanded", "false");
      await expect(answerText).toBeHidden();
    });

    test("publishes a self canonical and hreflang alternates", async ({
      page,
    }) => {
      const origin = (
        process.env.NEXT_PUBLIC_URL ?? new URL(page.url()).origin
      ).replace(/\/+$/, "");

      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        `${origin}/${locale}`,
      );
      for (const alt of ["ar", "en"]) {
        await expect(
          page.locator(`link[rel="alternate"][hreflang="${alt}"]`),
        ).toHaveAttribute("href", `${origin}/${alt}`);
      }
    });
  });
}
