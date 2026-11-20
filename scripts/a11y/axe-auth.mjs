#!/usr/bin/env node
/**
 * scripts/a11y/axe-auth.mjs — authenticated dashboard axe scan (ISSUE-128).
 *
 * Usage:  node scripts/a11y/axe-auth.mjs <email> <password> [viewPath ...]
 *         (view paths default to the §3 matrix: "/" and the 9 "?view=" surfaces)
 * Env:    A11Y_BASE_URL  (default http://localhost:3000)
 *         A11Y_DARK=1    scan with prefers-color-scheme: dark
 *         A11Y_SETTLE    SPA settle delay ms (default 1200)
 * Exit:   0 clean · 1 any violation · 2 usage error
 *
 * Real-form login on /login (input[type=email]/[type=password] → cookie
 * session), then axe each dashboard view. The seeded demo workspace provides
 * workspace-admin@wasil.ai / demo1234 (works without DEMO_MODE — the normal
 * login route verifies the seeded hash).
 *
 * Memory note (D18b): first-hit route compilation raises dev-server RSS —
 * scan in batches of ≤4 views and let the watchdog settle between batches.
 */
import { chromium } from "playwright";
import { VIEWS, scanPage, summarize, login } from "./_lib.mjs";

const [email, password, ...views] = process.argv.slice(2);
if (!email || !password) {
  console.error("usage: node scripts/a11y/axe-auth.mjs <email> <password> [viewPath ...]");
  process.exit(2);
}
const base = process.env.A11Y_BASE_URL || "http://localhost:3000";
const surfaces = views.length > 0 ? views : VIEWS;
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    colorScheme: process.env.A11Y_DARK === "1" ? "dark" : "light",
  });
  const page = await context.newPage();
  await login(page, base, email, password);
  let violations = 0;
  for (const view of surfaces) {
    violations += summarize(`${base}${view}`, await scanPage(page, `${base}${view}`));
  }
  process.exit(violations > 0 ? 1 : 0);
} catch (err) {
  console.error(err);
  process.exit(2);
} finally {
  await browser.close();
}
