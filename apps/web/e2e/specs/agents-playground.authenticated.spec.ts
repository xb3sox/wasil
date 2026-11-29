import { expect, test } from "@playwright/test";
import * as z from "zod";

function createMinimalPdfBytes(text: string): Buffer {
  const safeText = text.replace(/[()\\]/g, " ");
  const stream = `BT /F1 12 Tf 72 720 Td (${safeText}) Tj ET`;
  const objs = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${Buffer.byteLength(stream, "ascii")} >> stream\n${stream}\nendstream\nendobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objs) {
    offsets.push(Buffer.byteLength(body, "ascii"));
    body += obj;
  }
  const xrefOffset = Buffer.byteLength(body, "ascii");
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(body, "ascii");
}

// Needs a model provider and S3-backed knowledge indexing in the E2E
// environment, and its selectors predate the current knowledge/playground UI.
// Follow-up: https://github.com/xb3sox/wasil/issues/175
test.fixme("operator creates agent, indexes PDF, and verifies grounded citations + refusal in Playground", async ({
  page,
}) => {
  const runId = Date.now().toString(36);
  const orgSlug = `e2e-ws-${runId}`;
  let createdOrgId: string | undefined;

  try {
    await page.goto("/en/dashboard");
    const createOrgRes = await page.request.post(
      "/api/auth/organization/create",
      {
        data: { name: `E2E Workspace ${runId}`, slug: orgSlug },
      },
    );
    expect(createOrgRes.ok()).toBe(true);
    const createdOrgJson = z
      .object({ id: z.string().optional() })
      .parse(await createOrgRes.json());
    createdOrgId = createdOrgJson.id;

    await page.goto(`/en/dashboard/${orgSlug}/agents`);
    await page.getByLabel("Agent Name").fill("E2E Support Bot");
    await page.getByLabel("Slug").fill(`e2e-bot-${runId}`);
    await page.getByRole("button", { name: "Create Agent" }).click();

    await expect(page.getByText("E2E Support Bot")).toBeVisible();

    await page.getByRole("link", { name: "Knowledge" }).first().click();
    await expect(page.getByText("Upload Knowledge PDF")).toBeVisible();

    const pdfBuffer = createMinimalPdfBytes(
      "Annual plan refund policy: full refund within 30 days of purchase.",
    );
    await page.locator("#pdf-upload").setInputFiles({
      name: "refund-policy.pdf",
      mimeType: "application/pdf",
      buffer: pdfBuffer,
    });

    await page.getByRole("button", { name: "Upload & Index" }).click();
    await expect(page.getByText("ready")).toBeVisible({ timeout: 20_000 });

    await page.getByRole("link", { name: "Playground" }).first().click();
    const textbox = page.getByLabel("Playground message");
    await textbox.fill("What is the annual refund policy?");
    await textbox.press("Enter");

    await expect(page.getByText(/30 days/)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Verified Citations")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByRole("button", { name: /\[1\]/ }).click();
    await expect(page.locator("blockquote")).toContainText("30 days");

    await page.getByLabel("Strict Grounding Threshold (0.75)").click();
    await textbox.fill("Who won the 2022 World Cup?");
    await textbox.press("Enter");

    await expect(
      page.getByText(/I could not verify that from the available sources\./),
    ).toBeVisible({ timeout: 20_000 });
  } finally {
    if (createdOrgId) {
      await page.request
        .post("/api/auth/organization/delete", {
          data: { organizationId: createdOrgId },
        })
        .catch(() => undefined);
    }
  }
});
