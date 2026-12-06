import { expect, test } from "@playwright/test";

import { localized } from "../constants";
import { checkRoute, pinTheme } from "../helpers/a11y";
import {
  MATRIX_LOCALES,
  MATRIX_THEMES,
  MATRIX_VIEWPORTS,
  publicRoutes,
} from "../routes";

// Route matrix (#96): every public route x locale x theme x viewport, with no
// horizontal overflow and a screenshot per page in the report.

for (const { locale, dir } of MATRIX_LOCALES) {
  for (const theme of MATRIX_THEMES) {
    for (const viewport of MATRIX_VIEWPORTS) {
      test.describe(`${locale} ${theme} ${viewport.name}px`, () => {
        test.use({
          viewport: { width: viewport.width, height: viewport.height },
        });

        test("public routes fit the viewport", async ({ page }, testInfo) => {
          test.setTimeout(publicRoutes.length * 20_000);
          await pinTheme(page, theme);
          for (const route of publicRoutes) {
            await test.step(route.name, () =>
              checkRoute(page, testInfo, {
                locale,
                dir,
                theme,
                viewport: viewport.name,
                route,
                checkLatin: true,
              }),
            );
          }
        });
      });
    }
  }
}

const HERO_CTA = { ar: "أنشئ وكيلك", en: "Create your agent" } as const;
const MAX_TABS = 40;

for (const { locale } of MATRIX_LOCALES) {
  test(`${locale} landing: Tab reaches the main call to action`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(localized("/", locale));
    const cta = page
      .getByRole("main")
      .getByRole("link", { name: HERO_CTA[locale], exact: true })
      .first();
    await expect(cta).toBeVisible();

    let reached = false;
    for (let i = 0; i < MAX_TABS && !reached; i++) {
      await page.keyboard.press("Tab");
      reached = await cta.evaluate(
        (element) => element === document.activeElement,
      );
    }
    expect(reached, `CTA focused within ${MAX_TABS} Tab presses`).toBe(true);
  });
}

test.describe("mobile (375px)", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  for (const { locale } of MATRIX_LOCALES) {
    test(`${locale} marketing menu sheet traps focus and returns it on close`, async ({
      page,
    }) => {
      await page.goto(localized("/", locale));
      const trigger = page.locator("header [data-slot='sheet-trigger']");
      await expect(trigger).toBeVisible();
      await trigger.focus();
      await page.keyboard.press("Enter");

      const sheet = page.getByRole("dialog");
      await expect(sheet).toBeVisible();
      // Inside the open sheet and not one of the trap's focus guards.
      const isFocusInSheet = () =>
        page.evaluate(() => {
          const element = document.activeElement;
          const dialog = document.querySelector('[role="dialog"]');
          return (
            !!element &&
            !!dialog &&
            dialog.contains(element) &&
            !element.hasAttribute("data-base-ui-focus-guard")
          );
        });

      await expect.poll(isFocusInSheet, { message: "after open" }).toBe(true);
      for (let i = 0; i < 10; i++) {
        await page.keyboard.press("Tab");
        await expect
          .poll(isFocusInSheet, { message: `after Tab ${i + 1}` })
          .toBe(true);
      }
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press("Shift+Tab");
        await expect
          .poll(isFocusInSheet, { message: `after Shift+Tab ${i + 1}` })
          .toBe(true);
      }

      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
      await expect(trigger).toBeFocused();
    });
  }
});

for (const { locale } of MATRIX_LOCALES) {
  test(`${locale} landing: reduced motion plays no movement (#357)`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(localized("/", locale));
    await page.waitForLoadState("load");
    // Bring every scroll-triggered scene into view once.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) {
        window.scrollTo(0, y);
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    });
    const moving = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((animation) => {
          const effect = animation.effect;
          if (!(effect instanceof KeyframeEffect)) return false;
          // Scroll-driven animations (`.reveal`) report a percentage
          // duration, not milliseconds: any non-zero one counts as motion.
          const raw = effect.getComputedTiming().duration ?? 0;
          const duration =
            typeof raw === "number" ? raw : Number.parseFloat(String(raw));
          const moves = Number.isNaN(duration) || duration > 1;
          const props = effect
            .getKeyframes()
            .flatMap((frame) => Object.keys(frame));
          return (
            moves &&
            props.some((prop) =>
              ["transform", "translate", "scale", "rotate"].includes(prop),
            )
          );
        })
        .map((animation) => {
          const target = (animation.effect as KeyframeEffect).target;
          return target instanceof Element
            ? `${target.tagName.toLowerCase()}.${[...target.classList].slice(0, 3).join(".")}`
            : "unknown";
        }),
    );
    expect(moving, "animations that move under reduced motion").toEqual([]);
  });
}
