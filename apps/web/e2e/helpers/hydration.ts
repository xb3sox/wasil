import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Fills a password field and waits until React has hydrated the form.
 *
 * The show-password toggle next to the field is disabled while the value is
 * empty, and only React enables it. Once it is enabled, React owns the form,
 * so the submit goes through React rather than a native form post. WebKit
 * hydrates later than Chromium, and a click before hydration was lost.
 */
export const fillPasswordWhenHydrated = async (
  page: Page,
  field: Locator,
  value: string,
  toggleName: string | RegExp = "Show password",
) => {
  const toggle = page.getByRole("button", { name: toggleName });
  await expect(async () => {
    await field.fill(value);
    await expect(toggle).toBeEnabled({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
};
