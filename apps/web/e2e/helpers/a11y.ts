import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, type TestInfo } from "@playwright/test";

import { localized } from "../constants";

import type { MatrixRoute, MatrixTheme } from "../routes";

/** WCAG 2.0/2.1/2.2 A and AA rules. */
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** next-themes reads its choice from this localStorage key. */
const THEME_STORAGE_KEY = "theme";

/** Pins the theme for every document the page loads. */
export const pinTheme = async (page: Page, theme: MatrixTheme) => {
  await page.emulateMedia({ colorScheme: theme });
  await page.addInitScript(
    ([key, value]) => window.localStorage.setItem(key, value),
    [THEME_STORAGE_KEY, theme] as const,
  );
};

interface RouteCheck {
  locale: string;
  dir: string;
  theme: MatrixTheme;
  viewport: string;
  route: MatrixRoute;
}

/**
 * Opens one route of the matrix and checks it without stopping the test
 * (soft assertions, so one run reports every failing route): locale and
 * direction, theme, no horizontal overflow and no axe violations. Attaches a full-page
 * screenshot to the report, which CI uploads as an artifact.
 */
export const checkRoute = async (
  page: Page,
  testInfo: TestInfo,
  { locale, dir, theme, viewport, route }: RouteCheck,
) => {
  const label = `${locale}-${theme}-${viewport}-${route.name}`;
  await page.goto(localized(route.path, locale));
  await page.waitForLoadState("load");
  if (route.ready) {
    await expect
      .soft(page.locator(route.ready).first(), `${label}: content`)
      .toBeVisible({ timeout: 15_000 });
  }
  await page.evaluate(() => document.fonts.ready);

  const html = page.locator("html");
  await expect.soft(html, `${label}: dir`).toHaveAttribute("dir", dir);
  await expect.soft(html, `${label}: lang`).toHaveAttribute("lang", locale);
  if (theme === "dark") {
    await expect.soft(html, `${label}: theme`).toHaveClass(/\bdark\b/);
  } else {
    await expect.soft(html, `${label}: theme`).not.toHaveClass(/\bdark\b/);
  }

  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect
    .soft(scrollWidth, `${label}: horizontal overflow (${page.url()})`)
    .toBeLessThanOrEqual(clientWidth);

  // WCAG 2.2 AA (#96): every violation fails the route, listed as
  // "rule (impact): selectors" so the report says what to fix. Polled: some
  // ARIA wiring (Base UI's checkbox labels) lands only after hydration.
  await expect
    .configure({ soft: true })
    .poll(
      async () => {
        const { violations } = await new AxeBuilder({ page })
          .withTags(AXE_TAGS)
          .analyze();
        return violations.map(
          (v) =>
            `${v.id} (${v.impact ?? "n/a"}): ${v.nodes
              .slice(0, 5)
              .map((n) => n.target.join(" "))
              .join(", ")}`,
        );
      },
      { message: `${label}: axe (${page.url()})`, timeout: 10_000 },
    )
    .toEqual([]);

  // A very tall page can exceed the full-page capture limit: fall back to
  // the viewport rather than fail the route.
  const screenshot = await page
    .screenshot({ fullPage: true })
    .catch(() => page.screenshot());
  await testInfo.attach(`${label}.png`, {
    body: screenshot,
    contentType: "image/png",
  });
};
