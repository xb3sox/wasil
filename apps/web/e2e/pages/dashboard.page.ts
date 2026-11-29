import { expect, type Page } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import { localized } from "../constants";
import { installConsentBannerHandler } from "../helpers/consent";

export class DashboardPage {
  constructor(private readonly page: Page) {}

  async goto() {
    await installConsentBannerHandler(this.page);
    await this.page.goto(localized(pathsConfig.dashboard.user.index));
  }

  async waitForReady() {
    await expect(this.page).toHaveURL(/\/en\/dashboard\/?$/, {
      timeout: 15_000,
    });
    await expect(
      this.page
        .getByRole("navigation", { name: "breadcrumb" })
        .getByRole("link", { name: "Home" }),
    ).toBeVisible();
  }

  /** Creates an organization from the dashboard and returns its slug. */
  async createOrganization(name: string) {
    await this.page
      .getByRole("main")
      .getByRole("button", { name: "Create organization" })
      .click();
    const dialog = this.page.getByRole("dialog", {
      name: "Create organization",
    });
    await dialog.getByLabel("Name").fill(name);
    await dialog.getByRole("button", { name: "Create organization" }).click();

    await expect(this.page).toHaveURL(/\/en\/dashboard\/[^/]+$/, {
      timeout: 15_000,
    });
    const slug = new URL(this.page.url()).pathname.split("/").at(-1);
    expect(slug).toBeTruthy();
    return slug!;
  }

  async signOut(email: string) {
    // The sidebar user menu trigger shows the user's email.
    await this.page.getByRole("button", { name: email }).click();
    await this.page.getByRole("menuitem", { name: "Log out" }).click();
  }
}
