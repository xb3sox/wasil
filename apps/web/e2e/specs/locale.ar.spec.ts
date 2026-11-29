import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import { localized } from "../constants";

test("Arabic login page renders right-to-left with Arabic labels", async ({
  page,
}) => {
  await page.goto(localized(pathsConfig.auth.login, "ar"));

  await expect(page).toHaveURL(/\/ar\/auth\/login/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(
    page.getByRole("heading", { name: "أهلًا بعودتك! 👋" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "تسجيل الدخول", exact: true }),
  ).toBeVisible();
});
