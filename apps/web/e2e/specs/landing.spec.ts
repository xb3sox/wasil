import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import { localized } from "../constants";

const cases = [
  {
    locale: "ar",
    dir: "rtl",
    h1: "عملاؤك يسألون، وواصل يجيب بالعربية",
    cta: "أنشئ وكيلك",
    faq: "هل يعمل على واتساب؟",
  },
  {
    locale: "en",
    dir: "ltr",
    h1: "Your customers ask. Wasil answers in Arabic.",
    cta: "Create your agent",
    faq: "Does it work on WhatsApp?",
  },
] as const;

for (const { locale, dir, h1, cta, faq } of cases) {
  test.describe(`landing page (${locale})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(localized(pathsConfig.index, locale));
    });

    test("renders the localized hero with a sign-up CTA", async ({ page }) => {
      await expect(page.locator("html")).toHaveAttribute("dir", dir);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);

      const headings = page.getByRole("heading", { level: 1 });
      await expect(headings).toHaveCount(1);
      await expect(headings).toHaveText(h1);

      const primary = page
        .getByRole("main")
        .getByRole("link", { name: cta, exact: true })
        .first();
      await expect(primary).toHaveAttribute(
        "href",
        localized(pathsConfig.auth.register, locale),
      );
    });

    test("FAQ answers open as disclosure buttons", async ({ page }) => {
      const question = page.getByRole("button", { name: faq });
      await expect(question).toHaveAttribute("aria-expanded", "false");
      await question.click();
      await expect(question).toHaveAttribute("aria-expanded", "true");
    });

    test("publishes a self canonical and hreflang alternates", async ({
      page,
    }) => {
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        new RegExp(`/${locale}$`),
      );
      for (const alt of ["ar", "en"]) {
        await expect(
          page.locator(`link[rel="alternate"][hreflang="${alt}"]`),
        ).toHaveAttribute("href", new RegExp(`/${alt}$`));
      }
    });
  });
}
