import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import { e2eUser, localized } from "../constants";
import { deleteOrganization } from "../helpers/organization";
import { watchPageHealth } from "../helpers/page-health";
import { DashboardPage } from "../pages/dashboard.page";
import { SettingsPage } from "../pages/settings.page";

test("dashboard loads with a persisted session", async ({ page }) => {
  const health = watchPageHealth(page);
  const dashboard = new DashboardPage(page);

  await dashboard.goto();
  await dashboard.waitForReady();

  // Settle: late hydration errors and reload loops surface after first paint.
  health.resetDocumentLoads();
  await page.waitForTimeout(3_000);
  expect(health.documentLoads()).toBe(0);
  expect(health.errors).toEqual([]);
});

test("user can open account settings", async ({ page }) => {
  const settings = new SettingsPage(page);

  await settings.goto();
  await settings.waitForReady();

  const expectedName = e2eUser.email.split("@")[0] ?? "";
  await expect(page.locator("#user-edit-name")).toHaveValue(expectedName);
});

test("user creates an organization and an agent, and opens the inbox", async ({
  page,
}) => {
  const runId = Date.now().toString(36);
  const health = watchPageHealth(page);
  const dashboard = new DashboardPage(page);

  await dashboard.goto();
  await dashboard.waitForReady();
  const slug = await dashboard.createOrganization(`E2E Workspace ${runId}`);
  const organization = pathsConfig.dashboard.organization(slug);

  try {
    await page.goto(localized(organization.agents.index));
    await page.getByLabel("Agent Name").fill("E2E Support Bot");
    await page.getByLabel("Slug").fill(`e2e-bot-${runId}`);
    await page.getByRole("button", { name: "Create Agent" }).click();
    await expect(page.getByText("E2E Support Bot").first()).toBeVisible();

    await page.goto(localized(organization.inbox.index));
    await expect(
      page.getByRole("complementary", { name: "Conversations" }),
    ).toBeVisible();
    await expect(page.getByText("No conversations here")).toBeVisible();
    expect(health.errors).toEqual([]);
  } finally {
    await deleteOrganization(page, slug);
  }
});
