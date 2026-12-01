/**
 * Renders the Arabic Open Graph image (src/assets/og/og-ar.png).
 *
 * Why static: the dynamic ImageResponse (Satori) joins Arabic letters but
 * lays the words out in the wrong order, so the Arabic card is rendered by a
 * real browser instead and committed. The English card stays dynamic.
 *
 * Run after changing the Arabic hero title or eyebrow (a unit test fails
 * until you do):  node scripts/generate-og-ar.mjs
 */
import { chromium } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
// Inlined: a page without a URL cannot load file: fonts.
const font = (
  await readFile(new URL("src/assets/fonts/IBMPlexSansArabic-Bold.ttf", root))
).toString("base64");
const marketing = JSON.parse(
  await readFile(
    new URL("../../packages/i18n/src/translations/ar/marketing.json", root),
    "utf8",
  ),
);

const brand = marketing.product.title;
const title = marketing.landing.hero.title;
const eyebrow = marketing.landing.hero.eyebrow;

// Same tokens as src/lib/og-image.tsx (docs/BRAND.md, light theme, sRGB).
const html = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
@font-face { font-family: Plex; font-weight: 700; src: url("data:font/ttf;base64,${font}"); }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; background: #fafaf7; color: #171f28;
  font-family: Plex; font-weight: 700; border-block-start: 14px solid #395097;
  padding: 64px 80px; display: flex; flex-direction: column;
  justify-content: space-between; }
.brand { display: flex; align-items: center; gap: 20px; font-size: 52px; color: #395097; }
h1 { font-size: 76px; line-height: 1.25; max-width: 1000px; font-weight: 700; }
.pill { align-self: flex-start; font-size: 30px; color: #395097; background: #e9eefc;
  border: 2px solid #dfded8; border-radius: 999px; padding: 10px 28px; }
</style></head><body>
<div class="brand">
<svg width="72" height="72" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#395097"/><rect x="13" y="15" width="38" height="27" rx="13" fill="#fff"/><path fill="#fff" d="M26.5 40.5 L32 50.5 L37.5 40.5 Z"/><circle cx="24.5" cy="28.5" r="3.4" fill="#395097"/><circle cx="39.5" cy="28.5" r="3.4" fill="#395097"/><path d="M24.5 28.5 H39.5" stroke="#395097" stroke-width="3.2" stroke-linecap="round"/></svg>
<span>${brand}</span></div>
<h1>${title}</h1>
<div class="pill">${eyebrow}</div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
const png = await page.screenshot({ type: "png" });
await browser.close();

await writeFile(new URL("src/assets/og/og-ar.png", root), png);
// The unit test compares this with the live translations.
await writeFile(
  new URL("src/assets/og/og-ar.source.json", root),
  `${JSON.stringify(
    {
      brand,
      title,
      eyebrow,
    },
    null,
    2,
  )}\n`,
);
console.log("og-ar.png written");
