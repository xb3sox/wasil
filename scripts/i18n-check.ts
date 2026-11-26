/* eslint-disable no-console -- CLI script: stdout/stderr IS the output channel */
/**
 * i18n AR/EN parity checker (ISSUE-022).
 *
 * Mirrors src/lib/i18n/index.tsx exactly: same module list, same deep-merge
 * order, then compares the flattened leaf key-sets of the ar/en trees.
 * A missing key is invisible at runtime (t() falls back to Arabic, D11) —
 * this makes it an error instead.
 *
 * Exit codes: 0 = parity clean · 1 = missing/extra keys (or --strict ban hits).
 * Usage: bun scripts/i18n-check.ts [--strict]
 *
 * Terminology law: canonical EN⇄AR nouns live in src/lib/i18n/GLOSSARY.md
 * (ISSUE-107 P3-5); the BANNED list below is its mechanical drift guard.
 */
import { core } from "../src/lib/i18n/dicts/core";
import { marketing } from "../src/lib/i18n/dicts/marketing";
import { agents } from "../src/lib/i18n/dicts/agents";
import { inbox } from "../src/lib/i18n/dicts/inbox";
import { ops } from "../src/lib/i18n/dicts/ops";
import { crawler } from "../src/lib/i18n/dicts/crawler";
import { wactions } from "../src/lib/i18n/dicts/wactions";
import { sharepage } from "../src/lib/i18n/dicts/sharepage";
import { exports } from "../src/lib/i18n/dicts/exports";
import { shellfix } from "../src/lib/i18n/dicts/shellfix";
import { settingsfix } from "../src/lib/i18n/dicts/settingsfix";
import { datafix } from "../src/lib/i18n/dicts/datafix";
import { inboxfix } from "../src/lib/i18n/dicts/inboxfix";
import { authfix } from "../src/lib/i18n/dicts/authfix";
import { platform } from "../src/lib/i18n/dicts/platform";
import { chatfix } from "../src/lib/i18n/dicts/chatfix";
import { mission } from "../src/lib/i18n/dicts/mission";
import { uifix } from "../src/lib/i18n/dicts/uifix";
import { onboarding } from "../src/lib/i18n/dicts/onboarding";
import { HELP_CATEGORIES } from "../src/components/app/help/help-faq";

type Dict = Record<string, unknown>;
type Lang = "ar" | "en";

// Keep in lockstep with index.tsx DICT_SOURCES — a new dict module not added
// here gives false confidence, hence the count assert below.
// ISSUE-107: this list had drifted (checked a dead `help` module and missed
// chatfix/mission/uifix, so the CI gate could pass while runtime keys were
// unchecked). Now byte-equal to index.tsx's merge list.
const DICT_SOURCES = [core, marketing, agents, inbox, ops, crawler, wactions, sharepage, exports, shellfix, settingsfix, datafix, inboxfix, authfix, platform, chatfix, mission, uifix, onboarding];
const EXPECTED_MODULE_COUNT = 19;

function deepMerge(target: Dict, src: Dict): Dict {
  const out: Dict = { ...target };
  for (const [k, v] of Object.entries(src)) {
    if (v && typeof v === "object" && !Array.isArray(v) && typeof out[k] === "object" && out[k] !== null) {
      out[k] = deepMerge(out[k] as Dict, v as Dict);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function mergedDicts(lang: Lang): Dict {
  return DICT_SOURCES.reduce(
    (acc, d) => deepMerge(acc, (d as unknown as Record<Lang, Dict>)[lang]),
    {} as Dict,
  );
}

/** Flatten nested objects into dotted leaf paths. Keys whose value is not a
 *  string (e.g. a deliberately nested object) are recursed into instead. */
function flatten(obj: Dict, prefix = "", out: Set<string> = new Set()): Set<string> {
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      flatten(v as Dict, path, out);
    } else {
      out.add(path);
    }
  }
  return out;
}

// ISSUE-107 P3-5 glossary drift guard: workspace/business/brand confusables
// must stay at zero (see src/lib/i18n/GLOSSARY.md). دوام-adjacent legal copy
// was surveyed — no false-positive surface exists in the dict tree.
const BANNED = [
  "دردشة",
  "بوت",
  // workspace confusables (canonical: مساحة العمل)
  "منطقة العمل",
  "المنظمة",
  "المؤسسة",
  "المنشأة",
] as const;

function scanBanList(lang: Lang, dict: Dict): string[] {
  const hits: string[] = [];
  const walk = (obj: Dict, path: string) => {
    for (const [k, v] of Object.entries(obj)) {
      const p = path ? `${path}.${k}` : k;
      if (typeof v === "string") {
        if (BANNED.some((w) => v.includes(w))) hits.push(`${lang}:${p}`);
      } else if (v && typeof v === "object") {
        walk(v as Dict, p);
      }
    }
  };
  walk(dict, "");
  return hits;
}

function main() {
  const strict = process.argv.includes("--strict");
  if (DICT_SOURCES.length !== EXPECTED_MODULE_COUNT) {
    console.error(`i18n-check: dict module count is ${DICT_SOURCES.length}, expected ${EXPECTED_MODULE_COUNT} — update both index.tsx and this checker in lockstep.`);
    process.exit(1);
  }

  const ar = mergedDicts("ar");
  const en = mergedDicts("en");
  const arKeys = flatten(ar);
  const enKeys = flatten(en);

  let failed = false;

  const missingInEn = [...arKeys].filter((k) => !enKeys.has(k)).sort();
  const missingInAr = [...enKeys].filter((k) => !arKeys.has(k)).sort();
  if (missingInEn.length) {
    failed = true;
    console.error(`✗ missing in EN (${missingInEn.length}):`);
    for (const k of missingInEn) console.error(`  ${k}`);
  }
  if (missingInAr.length) {
    failed = true;
    console.error(`✗ missing in AR (${missingInAr.length}):`);
    for (const k of missingInAr) console.error(`  ${k}`);
  }

  // Ban-list: warnings by default, failures under --strict (Requirement 3).
  const banHits = [...scanBanList("ar", ar), ...scanBanList("en", en)];
  if (banHits.length) {
    for (const h of banHits) console.error(`${strict ? "✗" : "⚠"} banned term ${h}`);
    if (strict) failed = true;
  }

  // Help FAQ structural parity (ISSUE-107 P3-2): help-faq.ts lives outside
  // the dict tree, so it needs its own pin — same category ids in order, same
  // FAQ count per category, and syn present in ar ⇔ present in en per index
  // (a syn on one side only would make the two help searches diverge).
  const faqAr = HELP_CATEGORIES.ar;
  const faqEn = HELP_CATEGORIES.en;
  const faqErrors: string[] = [];
  if (faqAr.length !== faqEn.length) {
    faqErrors.push(`category count ar=${faqAr.length} en=${faqEn.length}`);
  } else {
    faqAr.forEach((cat, i) => {
      const twin = faqEn[i];
      if (!twin || twin.id !== cat.id) faqErrors.push(`category #${i} id mismatch ar=${cat.id} en=${twin?.id ?? "?"}`);
      if (twin && twin.faqs.length !== cat.faqs.length) faqErrors.push(`category ${cat.id} faq count ar=${cat.faqs.length} en=${twin.faqs.length}`);
      cat.faqs.forEach((f, j) => {
        const twinFaq = twin?.faqs[j];
        const synAr = !!f.syn;
        const synEn = !!twinFaq?.syn;
        if (synAr !== synEn) faqErrors.push(`${cat.id}[${j}] syn presence mismatch (ar=${synAr} en=${synEn})`);
      });
    });
  }
  if (faqErrors.length) {
    failed = true;
    console.error("✗ help-faq structural parity:");
    for (const e of faqErrors) console.error(`  ${e}`);
  }

  if (failed) process.exit(1);
  const faqCount = faqAr.reduce((n, c) => n + c.faqs.length, 0);
  console.log(`i18n-check: OK — ${arKeys.size} AR keys, ${enKeys.size} EN keys, parity clean${banHits.length ? `, ${banHits.length} ban-list warning(s)` : ""}; help-faq ${faqCount}/${faqCount} FAQs structurally paired.`);
}

main();
