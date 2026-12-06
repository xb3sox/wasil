import { expect, test } from "@playwright/test";

import { localized } from "../constants";
import { withWorkspace } from "../helpers/workspace";

/**
 * The operator's grounding journey, end to end with no mocks: a PDF goes
 * through the real upload path (presigned PUT to S3, RustFS in
 * docker-compose), the worker indexes it with the offline embedder, and the
 * Test tab answers from it with the deterministic gateway
 * (AI_CHAT_PROVIDER/AI_EMBEDDING_PROVIDER=offline in playwright.config.ts),
 * so no paid model is called. Strict grounding then refuses an off-topic
 * question.
 */

test("operator indexes a PDF, gets a cited answer in the Test tab and a strict-grounding refusal", async ({
  page,
}) => {
  test.setTimeout(180_000);

  await withWorkspace(page, "ground", async ({ agentId, routes }) => {
    // Upload through the Files tab and wait for the worker to index it.
    await page.goto(localized(`${routes.agents.knowledge(agentId)}?add=files`));
    const sheet = page.getByRole("dialog", { name: "Add sources" });
    await expect(sheet).toBeVisible();
    await page.getByTestId("knowledge-file-input").setInputFiles({
      name: "refund-policy.pdf",
      mimeType: "application/pdf",
      buffer: createMinimalPdfBytes(
        "Annual plan refund policy: full refund within 30 days of purchase.",
      ),
    });
    const upload = sheet
      .getByRole("listitem")
      .filter({ hasText: "refund-policy.pdf" });
    await expect(upload).toContainText("Ready", { timeout: 90_000 });

    // Ask in the Test tab (the agent home).
    await page.goto(localized(routes.agents.detail(agentId)));
    const panel = page.getByRole("complementary", {
      name: "Sources and settings",
    });
    const composer = page.getByRole("textbox", { name: "Playground message" });
    const messages = page.getByLabel("Messages");
    await composer.fill("What is the annual plan refund policy?");
    await composer.press("Enter");

    const citation = page.getByRole("button", {
      name: /\[1\].*refund-policy\.pdf/,
    });
    await expect(citation).toBeVisible({ timeout: 30_000 });
    await expect(messages).toContainText(
      "Based on the available sources: Annual plan refund policy: full refund within 30 days of purchase.",
    );

    // The verified citation shows the quoted passage beside the chat.
    await citation.click();
    await expect(
      panel.getByRole("heading", { name: "Verified Citations" }),
    ).toBeVisible();
    await expect(panel.locator("blockquote")).toContainText("30 days");

    // Strict grounding: an off-topic question is refused, not answered.
    await panel
      .getByRole("switch", { name: "Strict Grounding Threshold (0.75)" })
      .click();
    await composer.fill("Who won the 2022 World Cup?");
    await composer.press("Enter");
    await expect(
      messages.getByText("I could not verify that from the available sources."),
    ).toBeVisible({ timeout: 30_000 });
  });
});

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
