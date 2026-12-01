import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import { localized } from "../constants";
import { deleteOrganization } from "../helpers/organization";
import { seedConversations } from "../helpers/overview-seed";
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
  expect(
    created.ok(),
    `create organization: ${created.status()} ${await created.text()}`,
  ).toBe(true);
  const { id } = (await created.json()) as { id: string };
  const routes = pathsConfig.dashboard.organization(slug);

  try {
    await page.goto(localized(routes.index));
    const setup = page.getByTestId("home-setup");
    await expect(
      setup.getByRole("heading", { name: "Get your agent live" }),
    ).toBeVisible();
    await expect(setup).toContainText("0 of 4 done");

    // Hidden by this member, it stays hidden after a reload and comes back.
    await setup
      .getByRole("button", { name: "Hide the setup checklist" })
      .click();
    const hidden = page.getByTestId("home-setup-hidden");
    await expect(hidden).toContainText("0 of 4 done");
    await page.reload();
    await expect(setup).toHaveCount(0);
    await hidden.getByRole("button", { name: "Show setup steps" }).click();
    await expect(setup).toBeVisible();
    await page.reload();
    await expect(setup).toBeVisible();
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
    await expect(setup).toContainText("1 of 4 done");
    await expect(setup.locator('[data-step="create"]')).toHaveAttribute(
      "data-done",
      "true",
    );
    await expect(setup.locator('[data-step="knowledge"]')).toHaveAttribute(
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

test.describe("mobile (375px), Arabic", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("a populated Home shows the numbers, the chart and its table", async ({
    page,
  }) => {
    const health = watchPageHealth(page);
    await page.goto(localized("/"));
    const runId = Date.now().toString(36) + Math.floor(Math.random() * 1e3);
    const slug = `e2e-home-ar-${runId}`;
    const origin = new URL(page.url()).origin;
    const created = await page.request.post("/api/auth/organization/create", {
      data: { name: `E2E Home AR ${runId}`, slug },
      headers: { origin },
    });
    expect(
      created.ok(),
      `create organization: ${created.status()} ${await created.text()}`,
    ).toBe(true);
    const { id } = (await created.json()) as { id: string };
    try {
      const agent = await page.request.post(`/api/organizations/${id}/agents`, {
        data: { name: "مساعد", slug: `home-ar-${runId}` },
        headers: { origin },
      });
      expect(agent.status()).toBe(201);
      const agentId = ((await agent.json()) as { agent: { id: string } }).agent
        .id;
      await seedConversations({
        workspaceId: id,
        agentId,
        daysAgo: [0, 0, 1, 3, 3, 3],
      });

      await page.goto(
        localized(pathsConfig.dashboard.organization(slug).index, "ar"),
      );
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await expect(
        page.getByRole("heading", { name: "المحادثات يوميًا" }),
      ).toBeVisible();
      // Scoped to the page region: while the streamed Home segment is being
      // revealed, its not-yet-moved copy can still sit in a hidden node at the
      // end of <body> (strict-mode violation in Chrome CI run 46354290004).
      await expect(
        page.getByRole("main").getByText(/إجمالي المحادثات 6/),
      ).toBeVisible();
      // Nothing in the 7 days before: a delta without a made-up percent.
      await expect(page.getByRole("main")).toContainText(
        "لا شيء في الأيام الـ7 السابقة",
      );
      // The lazy chart mounts on the client; in Arabic time runs right to
      // left, so the oldest day's tick sits to the right of today's.
      await expect(page.locator(".recharts-wrapper")).toBeVisible();
      const ticks = page.locator(
        ".recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-value",
      );
      await expect.poll(() => ticks.count()).toBeGreaterThan(1);
      const tickX = await ticks.evaluateAll((nodes) =>
        nodes.map((node) => node.getBoundingClientRect().x),
      );
      expect(tickX.length).toBeGreaterThan(1);
      expect(tickX[0]!).toBeGreaterThan(tickX.at(-1)!);

      await page.getByText("اعرضها كجدول").click();
      const rows = page.locator("details table tbody tr");
      await expect(rows).toHaveCount(7);
      // Oldest first: 3 days ago had 3, yesterday 1, today 2.
      const counts = await rows.evaluateAll((trs) =>
        trs.map((tr) => tr.querySelectorAll("td")[1]?.textContent ?? ""),
      );
      expect(counts).toEqual(["0", "0", "0", "3", "0", "1", "2"]);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
      await page.waitForTimeout(1_500);
      expect(health.errors).toEqual([]);
    } finally {
      await deleteOrganization(page, slug);
    }
  });
});
