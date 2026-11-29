import { expect, type Page } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import { localized } from "../constants";
import { installConsentBannerHandler } from "../helpers/consent";

export class SettingsPage {
  constructor(private readonly page: Page) {}

  async goto() {
    await installConsentBannerHandler(this.page);
    await this.page.goto(localized(pathsConfig.dashboard.user.settings.index));
    await expect(this.page).toHaveURL(/\/en\/dashboard\/settings/);
  }

  async waitForReady() {
    await expect(
      this.page
        .getByRole("navigation", { name: "breadcrumb" })
        .getByText("Settings"),
    ).toBeVisible();
    await expect(this.page.locator("#user-edit-name")).toBeVisible();
  }
}
