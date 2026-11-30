import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import { localized } from "../constants";
import { deleteOrganization } from "../helpers/organization";
import { watchPageHealth } from "../helpers/page-health";

const DEMO_TEXT =
  /MRR|Monthly recurring revenue|Activation rate|Plan distribution|Page views/;

test("a fresh workspace Home shows the setup steps, then tracks the agent", async ({
  page,
}) => {
  const health = watchPageHealth(page);
  await page.goto(localized("/"));
  const runId = Date.now().toString(36) + Math.floor(Math.random() * 1e3);
  const slug = `e2e-home-${runId}`;
  const origin = new URL(page.url()).origin;
  const created = await page.request.post("/api/auth/organization/create", {
    data: { name: `E2E Home ${runId}`, slug },
    headers: { origin },
  });
  expect(created.ok()).toBe(true);
  const { id } = (await created.json()) as { id: string };
  const routes = pathsConfig.dashboard.organization(slug);

  try {
    await page.goto(localized(routes.index));
    const setup = page.getByTestId("home-setup");
    await expect(
      setup.getByRole("heading", { name: "Get your agent live" }),
    ).toBeVisible();
    await expect(setup).toContainText("0 of 3 done");
    await expect(setup.locator('[data-step="create"]')).toHaveAttribute(
      "data-state",
      "todo",
    );
    await expect(setup.locator(`a[href$="${routes.agents.new}"]`)).toHaveText(
      "Create your agent",
    );
    // No numbers before there is an agent, and none of the template's demo.
    await expect(page.getByText("Conversations started")).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText(DEMO_TEXT);

    const agent = await page.request.post(`/api/organizations/${id}/agents`, {
      data: { name: "Home Bot", slug: `home-${runId}` },
      headers: { origin },
    });
    expect(agent.status()).toBe(201);

    await page.reload();
    await expect(setup.locator('[data-step="create"]')).toHaveAttribute(
      "data-state",
      "needs-knowledge",
    );
    await expect(setup.locator('a[href$="/knowledge"]')).toHaveText(
      "Add knowledge",
    );
    await expect(page.getByText("Conversations started")).toBeVisible();
    await expect(
      page.getByText("Last 7 days: no conversations yet."),
    ).toBeVisible();

    await page.getByRole("link", { name: "Last 30 days" }).click();
    await expect(page).toHaveURL(/\?period=30$/);
    await expect(
      page.getByRole("link", { name: "Last 30 days" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(page.locator("main")).not.toContainText(DEMO_TEXT);
    await page.waitForTimeout(1_500);
    expect(health.errors).toEqual([]);
  } finally {
    await deleteOrganization(page, slug);
  }
});
