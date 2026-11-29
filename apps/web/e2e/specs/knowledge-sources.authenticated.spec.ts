import { expect, test } from "@playwright/test";

import { pathsConfig } from "~/config/paths";

import { localized } from "../constants";
import { deleteOrganization } from "../helpers/organization";
import { DashboardPage } from "../pages/dashboard.page";

/**
 * The Add sources sheet on an agent's knowledge page. Text needs no S3 and no
 * network (the API falls back to a local embedder), so the whole path runs in
 * CI: open from the overview card, add text, see it listed, delete it. The
 * Files tab is checked for what it must reject in the browser; a real upload
 * needs S3 and is covered by the API tests.
 */
test("agent knowledge: add a text source from the sheet, see it listed, delete it, and reject unsupported files", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const runId = Date.now().toString(36);
  const dashboard = new DashboardPage(page);
  await dashboard.goto();
  await dashboard.waitForReady();
  const slug = await dashboard.createOrganization(`E2E Knowledge ${runId}`);
  const origin = new URL(page.url()).origin;
  const organization = pathsConfig.dashboard.organization(slug);

  try {
    const orgs = await page.request.get("/api/auth/organization/list");
    const orgId = ((await orgs.json()) as { id: string; slug: string }[]).find(
      (item) => item.slug === slug,
    )?.id;
    expect(orgId).toBeTruthy();
    const created = await page.request.post(
      `/api/organizations/${orgId}/agents`,
      {
        data: { name: "Knowledge agent", slug: `know-${runId}` },
        headers: { origin },
      },
    );
    expect(created.status()).toBe(201);
    const { agent } = (await created.json()) as { agent: { id: string } };

    // The overview card's button deep-links to the sheet.
    await page.goto(localized(organization.agents.detail(agent.id)));
    await page.getByRole("button", { name: "Add sources" }).click();
    await expect(page).toHaveURL(/\/knowledge\?add=website$/);
    const sheet = page.getByRole("dialog", { name: "Add sources" });
    await expect(sheet).toBeVisible();
    await expect(
      sheet.getByRole("tab", { name: "Website", selected: true }),
    ).toBeVisible();

    // Files: an unsupported type is rejected before anything is uploaded.
    await sheet.getByRole("tab", { name: "Files" }).click();
    await page.getByTestId("knowledge-file-input").setInputFiles({
      name: "contract.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: Buffer.from("not supported"),
    });
    await expect(
      sheet.getByRole("alert").filter({ hasText: "contract.docx" }),
    ).toContainText("This file type isn't supported");
    await expect(sheet.getByText("Uploading")).toHaveCount(0);

    // Text: add a source and see it in the list.
    await sheet.getByRole("tab", { name: "Text" }).click();
    const panel = sheet.getByRole("tabpanel");
    await panel.getByLabel("Title").fill("Return policy");
    await panel
      .getByLabel("Content")
      .fill("Returns are accepted within 14 days with the receipt.");
    await expect(panel.getByText("53 / 500,000 characters")).toBeVisible();
    await panel.getByRole("button", { name: "Add text" }).click();

    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/knowledge$/);
    const row = page.getByRole("listitem").filter({ hasText: "Return policy" });
    await expect(row).toBeVisible();
    await expect(row).toContainText(/Ready|Processing/);
    await expect(row).toContainText("Ready", { timeout: 20_000 });
    // Focus returns to the control that opened the sheet.
    await expect(
      page.getByRole("button", { name: "Add sources" }).first(),
    ).toBeFocused();

    // Delete asks first.
    await row.getByRole("button", { name: "Delete Return policy" }).click();
    const confirm = page.getByRole("dialog", { name: "Delete this source?" });
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Delete Return policy" }).click();
    await confirm.getByRole("button", { name: "Delete" }).click();
    await expect(row).toHaveCount(0);
    await expect(page.getByText("No knowledge sources yet")).toBeVisible();
  } finally {
    await deleteOrganization(page, slug);
  }
});
