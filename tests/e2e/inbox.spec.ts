/**
 * ISSUE-135 / MS-16 — inbox triage journey (AR, desktop).
 *
 * list → conversation → reply → send → resolve (confirm dialog → banner).
 *
 * Login rides the REAL /api/auth/login surface (loginViaApi) because the
 * sign-in UI journey is auth.spec.ts's job — this spec starts where a real
 * operator already has a session. Rows are the kit Item anatomy
 * (button[data-slot="item"]) inside the list aside; replying appends a
 * message to a seeded demo conversation (demo data is idempotently
 * re-seedable — acceptable write, same as every manual audit round).
 */
import { test, expect } from "playwright/test";
import {
  SEL,
  attachSession,
  loginViaApi,
  matrixContext,
  open,
  pageErrorSink,
  settle,
} from "./helpers";

test.describe("inbox triage journey (MS-16)", () => {
  test("list → conversation → reply → send → resolve (ar)", async ({ browser }) => {
    // Memory law: the inbox view is the heaviest client compile in the app —
    // the FIRST-HIT compile burst OOM-killed the dev server when it followed
    // the chat/auth compiles with no settling (observed 2026-11-29). Give the
    // watchdog's RSS guard a full sample window before asking for it.
    await settle(16000);
    const ctx = await matrixContext(browser, {
      lang: "ar",
      theme: "light",
      mobile: false,
    });
    const page = await ctx.newPage();
    const sink = pageErrorSink(page);

    // Session via the real credential surface (server renders AppRoot).
    const token = await loginViaApi(page);
    await attachSession(ctx, token);

    await open(page, "/?view=inbox");

    // The shell + inbox list mount.
    const aside = page.locator(`aside[aria-label="${SEL.inboxAside.ar}"]`);
    await expect(aside).toBeVisible({ timeout: 45000 });
    const rows = aside.locator('button[data-slot="item"]');
    await expect(rows.first(), "seeded demo conversations render").toBeVisible();

    // Open the first conversation that still has a live composer (seeded
    // rows include RESOLVED ones — resolve must target a live thread).
    const composer = page.getByRole("textbox", { name: SEL.composer.ar });
    let opened = false;
    for (let i = 0; i < Math.min(await rows.count(), 5) && !opened; i++) {
      await rows.nth(i).click();
      try {
        await composer.waitFor({ state: "visible", timeout: 10000 });
        opened = true;
      } catch {
        /* RESOLVED (or otherwise closed) — try the next row */
      }
    }
    expect(opened, "a conversation with a live composer was opened").toBe(true);

    // Reply — unique marker so the sent bubble is unambiguous.
    const marker = `رد آلي من فحص E2E — ${Date.now()}`;
    await composer.fill(marker);
    await page
      .getByRole("button", { name: SEL.sendReply.ar })
      .click();
    await expect(
      page.getByText(marker),
      "the sent reply appears in the transcript"
    ).toBeVisible({ timeout: 30000 });

    // Resolve — more-actions dropdown → confirm dialog → resolved banner.
    await page.getByRole("button", { name: SEL.moreActions.ar }).click();
    await page.getByRole("menuitem", { name: SEL.resolve.ar }).click();
    await expect(
      page.getByRole("alertdialog").getByText(SEL.resolveTitle.ar)
    ).toBeVisible();
    // The dialog's confirm action carries the same resolve label.
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: SEL.resolve.ar })
      .click();
    await expect(
      page.getByText(SEL.resolvedBanner.ar),
      "resolved banner replaces the live composer"
    ).toBeVisible({ timeout: 30000 });

    sink.expectEmpty("inbox ar");
    await ctx.close();
    await settle();
  });
});
