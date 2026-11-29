/**
 * ISSUE-135 / MS-16 — auth journey on the dedicated /login page (ISSUE-050
 * decision: page over dialog).
 *
 * Journey: fill real labeled fields → wrong password stays on the form with
 * a visible field error (no redirect, no cookie) → correct seeded demo
 * credentials redirect to / and the app shell (sidebar nav) mounts.
 *
 * Out of scope, honestly: the 2FA challenge leg — no seeded account carries
 * an authenticator secret, and faking one is not allowed (credential law).
 */
import { test, expect } from "playwright/test";
import {
  DEMO_EMAIL,
  DEMO_PASSWORD,
  SEL,
  matrixContext,
  open,
  pageErrorSink,
  settle,
  type Lang,
} from "./helpers";

async function runSignInJourney(lang: Lang) {
  test(`sign-in journey (${lang})`, async ({ browser }) => {
    const ctx = await matrixContext(browser, {
      lang,
      theme: "light",
      mobile: false,
    });
    const page = await ctx.newPage();
    const sink = pageErrorSink(page);

    await open(page, "/login");
    // /login has no SSE — networkidle is safe here and lets hydration
    // settle (a pre-hydration click on the SSR'd submit button is lost;
    // the wrong-password probe below retries for that residual race).
    await page.waitForLoadState("networkidle");

    // Real labeled fields (FieldLabel htmlFor contract — auth-fields.tsx).
    // Submit is scoped to the panel's single <form> — the page copy also
    // uses the sign-in phrase elsewhere (mode toggle), strict mode must
    // resolve to exactly the submit control.
    const email = page.locator(SEL.emailField);
    const password = page.locator(SEL.passwordField);
    const submit = page
      .locator("form")
      .getByRole("button", { name: SEL.submit[lang] });

    await expect(email).toBeVisible({ timeout: 30000 });
    await expect(password).toBeVisible();
    await expect(submit).toBeEnabled();

    // 1) Wrong password — stays on /login, localized field error visible.
    // The submit click is retried: on a cold dev-server first paint the
    // SSR'd form renders before React attaches onSubmit — a click in that
    // window is silently lost (no request, no error). Re-fill + re-click
    // until the server answers (any visible error proves the round-trip).
    const fieldError = page.locator(SEL.passwordError);
    const formError = page.locator(SEL.formError);
    const errorVisible = fieldError.or(formError).first();
    let errorShown = false;
    for (let attempt = 0; attempt < 3 && !errorShown; attempt++) {
      await email.fill(DEMO_EMAIL);
      await password.fill("wrong-password-e2e");
      await submit.click();
      try {
        await errorVisible.waitFor({ state: "visible", timeout: 8000 });
        errorShown = true;
      } catch {
        /* pre-hydration click lost — retry */
      }
    }
    expect(errorShown, `${lang}: wrong password surfaces an error`).toBe(true);
    await expect(page).toHaveURL(/\/login/);
    const cookies = await ctx.cookies();
    expect(
      cookies.some((c) => c.name === "wasil_session"),
      `${lang}: failed login must not mint a session`
    ).toBe(false);

    // 2) Correct seeded credentials — redirect to / and the shell mounts.
    await email.fill(DEMO_EMAIL);
    await password.fill(DEMO_PASSWORD);
    await submit.click();
    await expect(page.locator(`nav[aria-label="${SEL.mainNav[lang]}"]`)).toBeVisible({
      timeout: 45000,
    });
    await expect(page).toHaveURL(/\/(\?|$)/);

    // Session cookie is httpOnly — presence is still observable via
    // context.cookies().
    expect(
      (await ctx.cookies()).some((c) => c.name === "wasil_session"),
      `${lang}: successful login mints the session cookie`
    ).toBe(true);

    sink.expectEmpty(`auth ${lang}`);
    await ctx.close();
    await settle();
  });
}

test.describe("auth journey (MS-16)", () => {
  runSignInJourney("ar");
  runSignInJourney("en");
});
