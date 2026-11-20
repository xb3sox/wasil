#!/usr/bin/env node
/**
 * scripts/a11y/axe-audit.mjs — public-surface axe scan (ISSUE-128).
 *
 * Usage:  node scripts/a11y/axe-audit.mjs http://localhost:3000 [/more/urls]
 * Env:    A11Y_DARK=1   scan with prefers-color-scheme: dark (theme-aware surfaces)
 *         A11Y_SETTLE   SPA settle delay ms (default 1200; use ≥2500 when a
 *                       surface runs entrance animations — scanning mid-fade
 *                       reports transient contrast hits on animating elements)
 * Exit:   0 clean · 1 any violation · 2 usage error
 *
 * Scans each URL against WCAG 2.x A/AA with axe-core injected inline
 * (dev CSP allows unsafe-inline). See docs/QUALITY_BASELINE.md §3 for the
 * re-run contract this implements.
 */
import { chromium } from "playwright";
import { scanPage, summarize } from "./_lib.mjs";

const urls = process.argv.slice(2);
if (urls.length === 0) {
  console.error("usage: node scripts/a11y/axe-audit.mjs <url> [<url>...]");
  process.exit(2);
}
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    colorScheme: process.env.A11Y_DARK === "1" ? "dark" : "light",
  });
  const page = await context.newPage();
  let violations = 0;
  for (const url of urls) {
    violations += summarize(url, await scanPage(page, url));
  }
  process.exit(violations > 0 ? 1 : 0);
} catch (err) {
  console.error(err);
  process.exit(2);
} finally {
  await browser.close();
}
