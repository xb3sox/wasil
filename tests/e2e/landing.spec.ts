/**
 * ISSUE-135 / MS-16 — landing surface matrix (AR/EN × light/dark ×
 * mobile/desktop) + reduced-motion contract.
 *
 * Replaces the manual agent-browser "does it render in both langs/themes"
 * audit rounds: every matrix cell asserts the D11 RTL law (lang/dir from the
 * wasil_lang cookie), the theme law (next-themes class on <html>), the hero
 * truth (accessible h1 name), CTA presence, keyboard reachability and a
 * zero-uncaught-error contract.
 *
 * NOTE waitUntil: the Living Console hero keeps an SSE socket open —
 * `networkidle` never settles; navigation uses domcontentloaded + selectors.
 */
import { test, expect, type Page } from "playwright/test";
import {
  LANDING_MATRIX,
  SEL,
  matrixContext,
  open,
  pageErrorSink,
  settle,
  type MatrixCase,
} from "./helpers";

const CELL = (c: MatrixCase) =>
  `${c.lang}/${c.theme}/${c.mobile ? "mobile" : "desktop"}`;

async function assertMatrixCell(page: Page, c: MatrixCase) {
  const label = CELL(c);

  // D11 — the layout resolves lang/dir from the wasil_lang cookie.
  await expect(page.locator("html")).toHaveAttribute("lang", c.lang, {
    timeout: 30000,
  });
  await expect(page.locator("html")).toHaveAttribute(
    "dir",
    c.lang === "ar" ? "rtl" : "ltr"
  );

  // Theme law — next-themes attribute="class" + enableSystem (colorScheme
  // emulation is the OS preference until the user picks explicitly).
  const cls = (await page.locator("html").getAttribute("class")) ?? "";
  if (c.theme === "dark") {
    expect(cls, `${label}: html carries the dark class`).toContain("dark");
  } else {
    expect(cls.split(/\s+/), `${label}: light cell must not carry dark`).not.toContain("dark");
  }

  // Hero truth — deterministic accessible h1 name (QA S3 contract).
  const h1 = page.locator("h1");
  await expect(h1).toBeVisible();
  const name = ((await h1.getAttribute("aria-label")) ?? "").replace(/\s+/g, " ").trim();
  expect(name, `${label}: hero h1 accessible name`).toContain(
    c.lang === "ar" ? SEL.heroAria.ar : SEL.heroAria.en
  );

  // Primary CTA present in the header (visible at every breakpoint — the
  // ghost sign-in link hides below sm, the pill CTA never does).
  const cta = page.getByRole("button", {
    name: c.lang === "ar" ? SEL.navStart.ar : SEL.navStart.en,
  });
  await expect(cta.first()).toBeVisible();

  // Keyboard reachability — first Tab lands on a real interactive element
  // (skip link or header control), never the body.
  await page.keyboard.press("Tab");
  const activeTag = await page.evaluate(() => document.activeElement?.tagName ?? "");
  expect(
    ["A", "BUTTON", "INPUT", "TEXTAREA", "SELECT"].includes(activeTag),
    `${label}: first Tab reaches an interactive element (got <${activeTag}>)`
  ).toBe(true);
}

test.describe("landing matrix (MS-16)", () => {
  for (const c of LANDING_MATRIX) {
    test(`landing renders ${CELL(c)}`, async ({ browser }) => {
      const ctx = await matrixContext(browser, c);
      const page = await ctx.newPage();
      const sink = pageErrorSink(page);
      await open(page, "/");
      await assertMatrixCell(page, c);
      sink.expectEmpty(CELL(c));
      await ctx.close();
      // Memory law: the 8-cell matrix re-renders the same compiled route —
      // still let the watchdog sample between cells.
      await settle();
    });
  }

  test("reduced-motion: blanket + utility guards collapse motion", async ({ browser }) => {
    // Two contexts, same cell (AR/desktop/light) — the ONLY difference is
    // the emulated preference. Differential asserts prove the CSS responds
    // to the media query rather than coincidentally computing to 0.
    // Chromium renders 0.01ms as "1e-05s" — durations are parsed to ms
    // before comparing.
    const toMs = (s: string) => (s.endsWith("ms") ? parseFloat(s) : parseFloat(s) * 1000);
    const base = { lang: "ar" as const, theme: "light" as const, mobile: false };

    const plainCtx = await matrixContext(browser, base);
    const plain = await plainCtx.newPage();
    await open(plain, "/");
    await expect(plain.locator("h1")).toBeVisible();
    const plainBody = await plain.evaluate(() =>
      getComputedStyle(document.body).transitionDuration
    );
    const plainHero = await plain.evaluate(() => {
      const h1 = document.querySelector("h1");
      return h1 ? getComputedStyle(h1).animationName : null;
    });
    await plainCtx.close();

    // The reduce preference is the variable under test — it is NOT part of
    // the product matrix, so this context is built directly (lang cookie +
    // explicit light theme + reducedMotion emulation, desktop viewport).
    const reduced = await browser.newContext({
      colorScheme: "light",
      viewport: { width: 1280, height: 800 },
      reducedMotion: "reduce",
    });
    await reduced.addCookies([{ name: "wasil_lang", value: "ar", url: "http://localhost:3000" }]);
    await reduced.addInitScript(() => {
      try {
        window.localStorage.setItem("theme", "light");
      } catch {
        /* degrade to default */
      }
    });
    const rm = await reduced.newPage();
    await open(rm, "/");
    await expect(rm.locator("h1")).toBeVisible();
    const rmBody = await rm.evaluate(() =>
      getComputedStyle(document.body).transitionDuration
    );
    const rmHero = await rm.evaluate(() => {
      const h1 = document.querySelector("h1");
      return h1 ? getComputedStyle(h1).animationName : null;
    });
    await reduced.close();

    // Global blanket (globals.css): every element's transition-duration
    // collapses to 0.01ms under reduce — body carries no animation class,
    // so its duration is the blanket's own fingerprint.
    expect(toMs(plainBody), "no-preference body transitionDuration").toBe(0);
    expect(toMs(rmBody), "reduce body transitionDuration (blanket)").toBeCloseTo(0.01, 2);

    // Per-utility guard: .animate-in-up (hero entrance) is animation:none
    // under reduce, a real keyframe name otherwise.
    expect(plainHero, "no-preference hero animation is a named keyframe").toBeTruthy();
    expect(plainHero, "no-preference hero animation is a named keyframe").not.toBe("none");
    expect(rmHero, "reduce hero animation killed by the guard").toBe("none");
  });
});
