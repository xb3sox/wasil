/**
 * Shared runner library for the Wasil AI a11y audit (ISSUE-128).
 *
 * Method (preserved from the pre-repo runners whose 2026-11-13 results are
 * recorded in docs/QUALITY_BASELINE.md §3): headless Chromium via Playwright,
 * axe-core injected INLINE (the dev CSP allows unsafe-inline — required for
 * Next dev), full-document scan against WCAG 2.x A/AA tags.
 *
 * Browsers: `bunx playwright install chromium` once per machine
 * (PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 in CI — the suite does not run there).
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require2 = createRequire(import.meta.url);
export const SETTLE_MS = Number(process.env.A11Y_SETTLE ?? 1200);
export const DARK = process.env.A11Y_DARK === "1";

/** The dashboard surfaces the §3 matrix covers (documented order). */
export const VIEWS = [
  "/",
  "/?view=inbox",
  "/?view=agents",
  "/?view=settings",
  "/?view=channels",
  "/?view=knowledge",
  "/?view=leads",
  "/?view=appointments",
  "/?view=analytics",
  "/?view=billing",
];

function axeSource() {
  return readFileSync(require2.resolve("axe-core/axe.min.js"), "utf8");
}

export async function scanPage(page, url) {
  await page.goto(url, { waitUntil: "networkidle", timeout: 45_000 });
  await page.waitForTimeout(SETTLE_MS);
  await page.addScriptTag({ content: axeSource() });
  return page.evaluate(() =>
    window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    }),
  );
}

export function summarize(surface, results) {
  const byImpact = (impact) => results.violations.filter((v) => v.impact === impact).length;
  console.log(
    `[${surface}] violations: ${results.violations.length} (critical ${byImpact("critical")} · serious ${byImpact(
      "serious",
    )} · moderate ${byImpact("moderate")} · minor ${byImpact("minor")}) · passes: ${results.passes.length} · mode: ${
      DARK ? "dark" : "light"
    }`,
  );
  for (const v of results.violations) {
    console.log(`  ✗ ${v.id} [${v.impact}] — ${v.help} (${v.nodes.length} nodes)`);
    for (const n of v.nodes.slice(0, 3)) {
      console.log(`      ${n.target.join(" ")}`);
      console.log(`      ${n.failureSummary.split("\n").join(" | ").slice(0, 220)}`);
    }
    console.log(`      ${v.helpUrl}`);
  }
  return results.violations.length;
}

/** Real-form login through /login (cookie session; works with seeded demo users). */
export async function login(page, base, email, password) {
  await page.goto(`${base}/login`, { waitUntil: "networkidle", timeout: 45_000 });
  await page.waitForTimeout(SETTLE_MS);
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 20_000 });
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(SETTLE_MS);
}

/** Icon-only button sweep: buttons/[role=button] with no accessible name. */
export async function unnamedButtons(page, url) {
  await page.goto(url, { waitUntil: "networkidle", timeout: 45_000 });
  await page.waitForTimeout(SETTLE_MS);
  return page.evaluate(() => {
    const nameOf = (el) =>
      (
        el.getAttribute("aria-label") ||
        document.getElementById(el.getAttribute("aria-labelledby") || "")?.textContent ||
        el.getAttribute("title") ||
        el.textContent ||
        ""
      ).trim();
    return Array.from(document.querySelectorAll('button, [role="button"]'))
      .filter((el) => !nameOf(el) && el.getAttribute("aria-hidden") !== "true")
      .map((el) => el.outerHTML.replace(/\s+/g, " ").slice(0, 200));
  });
}
