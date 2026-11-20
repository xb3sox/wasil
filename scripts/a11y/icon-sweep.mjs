#!/usr/bin/env node
/**
 * scripts/a11y/icon-sweep.mjs — icon-only button accessible-name sweep (ISSUE-128).
 *
 * Usage:  node scripts/a11y/icon-sweep.mjs <email> <password>
 * Env:    A11Y_BASE_URL  (default http://localhost:3000)
 *         A11Y_DARK=1 / A11Y_SETTLE  (same as the axe runners)
 * Exit:   0 no unnamed buttons · 1 any unnamed button · 2 usage error
 *
 * Sweeps the public surfaces (unauthenticated) + the §3 dashboard views
 * (authenticated) for buttons / [role=button] with NO accessible name
 * (aria-label, aria-labelledby, title, text content all empty) and not
 * aria-hidden. Every hit is a finding to triage — some may be deliberate
 * (see the 2026-11-13 record's false-positive notes in QUALITY_BASELINE §3).
 */
import { chromium } from "playwright";
import { VIEWS, login, unnamedButtons } from "./_lib.mjs";

const [email, password] = process.argv.slice(2);
if (!email || !password) {
  console.error("usage: node scripts/a11y/icon-sweep.mjs <email> <password>");
  process.exit(2);
}
const base = process.env.A11Y_BASE_URL || "http://localhost:3000";
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    colorScheme: process.env.A11Y_DARK === "1" ? "dark" : "light",
  });
  const page = await context.newPage();
  let findings = 0;
  const publicSurfaces = ["/", "/login", "/help", "/chat/public-demo"];
  for (const s of publicSurfaces) {
    const hits = await unnamedButtons(page, `${base}${s}`);
    console.log(`[${s}] unnamed buttons: ${hits.length}`);
    for (const h of hits) console.log(`  ✗ ${h}`);
    findings += hits.length;
  }
  await login(page, base, email, password);
  for (const view of VIEWS) {
    const hits = await unnamedButtons(page, `${base}${view}`);
    console.log(`[${view}] unnamed buttons: ${hits.length}`);
    for (const h of hits) console.log(`  ✗ ${h}`);
    findings += hits.length;
  }
  process.exit(findings > 0 ? 1 : 0);
} catch (err) {
  console.error(err);
  process.exit(2);
} finally {
  await browser.close();
}
