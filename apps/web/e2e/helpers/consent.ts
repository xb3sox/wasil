import type { Page } from "@playwright/test";

/**
 * Dismiss the c15t consent banner (choosing "Reject All") whenever it would
 * intercept a click. Matches the English and Arabic labels.
 */
export const installConsentBannerHandler = async (page: Page) => {
  const banner = page.getByTestId("consent-banner-root");
  await page.addLocatorHandler(banner, async () => {
    await banner.getByRole("button", { name: /Reject All|رفض/ }).click();
  });
};
