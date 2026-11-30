import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import { localized } from "../constants";
import { CURRENCY_AMOUNT } from "../helpers/currency";
import { deleteOrganization } from "../helpers/organization";
import { watchPageHealth } from "../helpers/page-health";
import { DashboardPage } from "../pages/dashboard.page";

test("workspace billing settings show no template plans or prices", async ({
  page,
}) => {
  const dashboard = new DashboardPage(page);

  await dashboard.goto();
  await dashboard.waitForReady();
  const slug = await dashboard.createOrganization(
    `E2E Billing ${Date.now().toString(36)}`,
  );

  try {
    const health = watchPageHealth(page);
    const { billing } = pathsConfig.dashboard.organization(slug).settings;
    await page.goto(localized(billing));
    await expect(
      page.getByText("Billing is not enabled yet", { exact: true }),
    ).toBeVisible();
    for (const limit of [
      "Up to 3 agents",
      "Up to 100 agent replies per month",
      "Up to 20 knowledge sources per agent",
      "Up to 25 MB of storage",
    ]) {
      await expect(page.getByText(limit)).toBeVisible();
    }

    // The owner sees the (empty) tax invoices list; no payments exist here.
    const invoices = page.getByTestId("billing-invoices");
    await expect(invoices.getByText("Invoices", { exact: true })).toBeVisible();
    await expect(page.getByTestId("billing-invoices-empty")).toHaveText(
      "No invoices yet. An invoice appears here after each confirmed payment.",
    );

    // Whole page, sidebar included: no template catalog copy anywhere.
    const text = await page.locator("body").innerText();
    expect(text).not.toMatch(CURRENCY_AMOUNT);
    for (const name of [
      "Free",
      "Premium",
      "Enterprise",
      "Bestseller",
      "Upgrade",
    ]) {
      expect(text).not.toContain(name);
    }
    expect(health.errors).toEqual([]);
  } finally {
    await deleteOrganization(page, slug);
  }
});
