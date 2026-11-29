/**
 * ISSUE-135 / MS-16 — customer chat journey on the public share page
 * (/chat/public-demo) — the widget surface a visitor actually uses.
 *
 * Journey: page bootstraps a widget session, composer accepts an Arabic
 * message, the user bubble lands, and the assistant reply streams in (SSE —
 * no strict timing asserts, generous timeout; load-validate Phase B already
 * proves AI turns work in this sandbox).
 *
 * Both directions of the matrix law that matter on this surface: AR desktop
 * (primary RTL experience) + one mobile pass (390px — the composer must be
 * usable at the narrowest breakpoint).
 */
import { test, expect } from "playwright/test";
import {
  DEMO_CHAT,
  SEL,
  matrixContext,
  open,
  pageErrorSink,
  settle,
} from "./helpers";

async function runChatJourney(mobile: boolean) {
  test(`visitor sends a message and gets a reply (${mobile ? "mobile" : "desktop"})`, async ({
    browser,
  }) => {
    const ctx = await matrixContext(browser, {
      lang: "ar",
      theme: "light",
      mobile,
    });
    const page = await ctx.newPage();
    const sink = pageErrorSink(page);

    await open(page, DEMO_CHAT);

    // Share page bootstraps its own session (no auth by design).
    const composer = page.locator(SEL.chatComposer);
    await expect(composer).toBeVisible({ timeout: 30000 });
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

    // Send an Arabic question (same intent family as load-validate Phase B).
    const question = "مرحبا، ما هي ساعات عمل المتجر؟";
    await composer.fill(question);
    await page
      .getByRole("button", { name: SEL.chatSend.ar })
      .click();

    // The visitor's own bubble lands immediately (optimistic append — the
    // user content div is whitespace-pre-wrap, distinct from assistant
    // markdown containers).
    await expect(page.getByText(question).first()).toBeVisible();

    // The assistant reply streams in (SSE deltas → react-markdown). The
    // share page always opens with ONE assistant bubble (the agent's
    // welcome); a SECOND markdown container means the reply turn landed
    // with real content — no reply-copy guessing, purely structural.
    const assistantTurns = page.locator(
      '[role="log"] .break-words:not(.whitespace-pre-wrap)'
    );
    await expect(assistantTurns.nth(1)).toBeVisible({ timeout: 60000 });

    // Turn settled: composer re-enabled (the finally block runs only after
    // the stream completes or the watchdog aborts) + aria-busy cleared.
    await expect(composer).toBeEnabled({ timeout: 60000 });
    const replyText = (await assistantTurns.nth(1).textContent())?.trim();
    expect(replyText, "assistant reply carries non-empty content").toBeTruthy();

    sink.expectEmpty(`chat ${mobile ? "mobile" : "desktop"}`);
    await ctx.close();
    await settle();
  });
}

test.describe("chat share-page journey (MS-16)", () => {
  runChatJourney(false);
  runChatJourney(true);
});
