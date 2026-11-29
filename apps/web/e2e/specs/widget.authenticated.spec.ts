import { expect, test } from "@playwright/test";

import { DashboardPage } from "../pages/dashboard.page";

import type { Page } from "@playwright/test";

/**
 * The embed contract from the Deploy tab, on a cross-origin host page with
 * hostile global CSS. The host is 127.0.0.1 (a different origin from the app
 * on localhost, both loopback), added to the agent's allowed domains. Without
 * a model provider or knowledge the server streams the agent's grounded
 * refusal, which is a real stored reply.
 */
test("embedded widget opens in Arabic, right-to-left, and answers", async ({
  page,
}) => {
  const runId = Date.now().toString(36);
  const dashboard = new DashboardPage(page);
  await dashboard.goto();
  await dashboard.waitForReady();
  const slug = await dashboard.createOrganization(`E2E Widget ${runId}`);
  const origin = new URL(page.url()).origin;
  const orgId = await organizationId(page, slug);

  try {
    const created = await page.request.post(
      `/api/organizations/${orgId}/agents`,
      {
        data: { name: "مساعد واصل", slug: `widget-${runId}` },
        headers: { origin },
      },
    );
    expect(created.status()).toBe(201);
    const { agent } = (await created.json()) as { agent: { id: string } };
    const published = await page.request.post(
      `/api/organizations/${orgId}/agents/${agent.id}/releases`,
      { data: {}, headers: { origin } },
    );
    expect(published.ok()).toBe(true);

    const appUrl = new URL(origin);
    const hostOrigin = `${appUrl.protocol}//127.0.0.1:${appUrl.port || "80"}`;
    const domain = await page.request.post(
      `/api/organizations/${orgId}/agents/${agent.id}/domains`,
      { data: { domain: new URL(hostOrigin).host }, headers: { origin } },
    );
    expect(domain.status()).toBe(201);

    const hostUrl = `${hostOrigin}/e2e-widget-host`;
    await page.route(hostUrl, (route) =>
      route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: `<!doctype html><html lang="ar"><head><meta charset="utf-8">
<style>* { all: unset; font-size: 40px !important; } body { direction: ltr; }</style>
</head><body><p>Host page</p>
<script src="${origin}/widget.js" data-agent-id="${agent.id}" data-theme="light" defer></script>
</body></html>`,
      }),
    );
    await page.goto(hostUrl);

    const launcher = page.getByRole("button", { name: "افتح المحادثة" });
    await expect(launcher).toBeVisible({ timeout: 15_000 });
    // No custom brand colour: the Wasil teal token, not a server default.
    await expect(launcher).toHaveCSS("background-color", "rgb(7, 111, 111)");
    await launcher.click();

    const dialog = page.getByRole("dialog", { name: "مساعد واصل" });
    await expect(dialog).toBeVisible();
    await expect(page.locator("#relluma-widget-root .w")).toHaveAttribute(
      "dir",
      "rtl",
    );
    const input = dialog.getByRole("textbox", { name: "رسالتك" });
    await expect(input).toBeFocused();
    // Host CSS does not reach inside the shadow root.
    await expect(input).toHaveCSS("font-size", "16px");

    await input.fill("ما هي ساعات العمل؟ What are your hours?");
    await input.press("Enter");

    await expect(dialog.locator(".msg.user")).toContainText("ساعات العمل");
    const replies = dialog.locator(".msg.assistant");
    await expect(replies).toHaveCount(1, { timeout: 30_000 });
    await expect(replies.first()).toHaveText(/\S/);
    await expect(dialog.getByRole("alert")).toBeHidden();
    const conversationId = () =>
      page.evaluate((id) => {
        const raw = localStorage.getItem(`relluma_session_${id}`);
        return raw
          ? (JSON.parse(raw) as { conversationId: string }).conversationId
          : null;
      }, agent.id);
    const first = await conversationId();
    expect(first).toBeTruthy();

    // A follow-up turn reuses the conversation, so it needs the issued token
    // (a rejected token would start a new conversation).
    await input.fill("Thanks!");
    // Enabled once the first answer has finished streaming.
    await expect(dialog.getByRole("button", { name: "إرسال" })).toBeEnabled({
      timeout: 30_000,
    });
    await input.press("Enter");
    await expect(replies).toHaveCount(2, { timeout: 30_000 });
    await expect(replies.nth(1)).toHaveText(/\S/);
    await expect(dialog.getByRole("alert")).toBeHidden();
    expect(await conversationId()).toBe(first);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(launcher).toBeFocused();
  } finally {
    await page.request
      .post("/api/auth/organization/delete", {
        data: { organizationId: orgId },
        headers: { origin },
      })
      .catch(() => undefined);
  }
});

const organizationId = async (page: Page, slug: string) => {
  const list = await page.request.get("/api/auth/organization/list");
  const orgs = (await list.json()) as { id: string; slug: string }[];
  const id = orgs.find((org) => org.slug === slug)?.id;
  expect(id).toBeTruthy();
  return id ?? "";
};
