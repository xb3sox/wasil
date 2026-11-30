import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import { localized } from "../constants";
import { installConsentBannerHandler } from "../helpers/consent";
import { watchPageHealth } from "../helpers/page-health";

/** Sign-in fields in Arabic: inline errors and left-to-right codes (#92). */

const arabic = /[؀-ۿ]/;

test.beforeEach(async ({ page }) => {
  await installConsentBannerHandler(page);
});

test("ar: a field error is shown inline, in Arabic, and tied to its input", async ({
  page,
}) => {
  const health = watchPageHealth(page);
  await page.goto(localized(pathsConfig.auth.login, "ar"));

  const email = page.locator("#password-login-email");
  await email.fill("not-an-email");
  await page.locator("#password-login-form button[type='submit']").click();

  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(email).toHaveAttribute(
    "aria-describedby",
    "password-login-email-error",
  );
  const error = page.locator("#password-login-email-error");
  await expect(error).toBeVisible();
  await expect(error).toHaveText(arabic);

  expect(health.errors).toEqual([]);
});

test("ar: typed two-factor digits keep left-to-right order", async ({
  page,
}) => {
  const health = watchPageHealth(page);
  // Answer the password step with a two-factor challenge. Five digits never
  // complete the code, so nothing is verified.
  await page.route("**/api/auth/sign-in/email", (route) =>
    route.fulfill({ json: { twoFactorRedirect: true } }),
  );
  await page.goto(localized(pathsConfig.auth.login, "ar"));

  await page.locator("#password-login-email").fill("someone@example.com");
  await page.locator("#password-login-password").fill("placeholder-only");
  await page.locator("#password-login-form button[type='submit']").click();

  const code = page.getByLabel("الرمز", { exact: true });
  await expect(code).toHaveAttribute("id", "two-factor-totp-code");
  await expect(code).toHaveAttribute("dir", "ltr");
  await expect(code).toHaveAttribute("inputmode", "numeric");

  await code.pressSequentially("12345");
  const slots = await page
    .locator("[data-slot='input-otp-slot']")
    .evaluateAll((els) =>
      els.map((el) => ({
        text: el.textContent ?? "",
        x: el.getBoundingClientRect().x,
      })),
    );
  expect(slots.map((slot) => slot.text).join("")).toBe("12345");
  const xs = slots.map((slot) => slot.x);
  expect(xs).toEqual([...xs].sort((a, b) => a - b));

  expect(health.errors).toEqual([]);
});
