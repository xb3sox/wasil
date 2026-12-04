// i18n check (issue #110): keeps the AR/EN JSON translations in lockstep and
// enforces one term per concept (docs/BRAND.md §6 Glossary).
// - Fails when a namespace file or a key exists in one locale only.
//   Plural keys (`<base>_<form>` with a `<base>_other` sibling) compare by base;
//   each locale must carry its CLDR forms (en: one/other, ar: all six).
// - Warns (never fails) when an Arabic value uses a banned variant of a glossary term.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const TRANSLATIONS = "packages/i18n/src/translations";
const LOCALES = ["en", "ar"];
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

// Start of an Arabic word, allowing the attached prefixes و ف ب ل ك and ال.
const AR_START = String.raw`(?<![ء-ي])(?:[وفبلك])?(?:ال|لل)?`;
const ar = (stem) => new RegExp(`${AR_START}${stem}`, "u");

/** Banned variants from docs/BRAND.md §6. `use` is the canonical term. */
export const BANNED = [
  { pattern: ar("منظم[ةت]"), banned: "منظمة", use: "مساحة العمل" },
  { pattern: ar("مؤسس[ةت]"), banned: "مؤسسة", use: "مساحة العمل" },
  {
    pattern: ar("بوت(?:ات)?(?:ك|كم|نا|ه|ها)?(?![ء-ي])"),
    banned: "بوت",
    use: "وكيل",
  },
  { pattern: ar("دردش"), banned: "دردشة", use: "محادثة" },
  { pattern: ar("شرك[ةت]"), banned: "شركة", use: "النشاط التجاري" },
  { pattern: /بدون كود/u, banned: "بدون كود", use: "بدون برمجة" },
  { pattern: /الذكاء متوقف/u, banned: "الذكاء متوقف", use: "الرد الآلي متوقف" },
];

/**
 * Flattens a translation tree into `dottedKey -> plural forms`. A key is plural
 * only when its `<base>_other` sibling exists; plain keys and empty objects map
 * to an empty set.
 * @param {object} tree
 * @param {string} [prefix]
 * @param {Map<string, Set<string>>} [out]
 * @returns {Map<string, Set<string>>}
 */
export function flattenKeys(tree, prefix = "", out = new Map()) {
  const children = Object.entries(tree);
  if (prefix && !children.length) out.set(prefix.slice(0, -1), new Set());
  for (const [key, value] of children) {
    if (value && typeof value === "object") {
      flattenKeys(value, `${prefix}${key}.`, out);
      continue;
    }
    const form = PLURAL_SUFFIX.exec(key)?.[1];
    const base = key.replace(PLURAL_SUFFIX, "");
    if (!form || !(`${base}_other` in tree)) {
      out.set(`${prefix}${key}`, new Set());
      continue;
    }
    const path = `${prefix}${base}`;
    out.set(path, (out.get(path) ?? new Set()).add(form));
  }
  return out;
}

/**
 * Plural forms a locale must provide (CLDR), e.g. en: one/other, ar: all six.
 * @param {string} locale
 * @returns {string[]}
 */
const pluralForms = (locale) =>
  new Intl.PluralRules(locale).resolvedOptions().pluralCategories;

/**
 * Walks every string leaf of a translation tree.
 * @yields {[string, string]} `[dottedKey, value]`
 */
function* entries(tree, prefix = "") {
  for (const [key, value] of Object.entries(tree)) {
    if (value && typeof value === "object")
      yield* entries(value, `${prefix}${key}.`);
    else if (typeof value === "string") yield [`${prefix}${key}`, value];
  }
}

/** Banned glossary variants used in a string (diacritics and tatweel ignored). */
export function findBanned(text) {
  const plain = text.replace(/[ـً-ْ]/gu, "");
  return BANNED.filter((rule) => rule.pattern.test(plain));
}

/**
 * Compares locales given as `{ [locale]: { [namespace]: tree } }`.
 * Returns `errors` (missing files/keys) and `warnings` (banned terms in ar).
 */
export function check(trees) {
  const errors = [];
  const warnings = [];
  const [base, ...others] = Object.keys(trees);
  const namespaces = new Set(
    Object.values(trees).flatMap((t) => Object.keys(t)),
  );

  for (const ns of [...namespaces].sort()) {
    if (trees.ar?.[ns])
      for (const [key, value] of entries(trees.ar[ns]))
        for (const rule of findBanned(value))
          warnings.push(
            `ar/${ns}.json "${key}": uses "${rule.banned}", glossary term is "${rule.use}"`,
          );

    const missingIn = Object.keys(trees).filter((l) => !(ns in trees[l]));
    for (const locale of missingIn)
      errors.push(`${locale}/${ns}.json is missing`);
    if (missingIn.length) continue;

    const keys = Object.fromEntries(
      Object.entries(trees).map(([l, t]) => [l, flattenKeys(t[ns])]),
    );
    for (const other of others) {
      for (const key of keys[base].keys())
        if (!keys[other].has(key))
          errors.push(`${ns}: "${key}" exists in ${base} but not in ${other}`);
      for (const key of keys[other].keys())
        if (!keys[base].has(key))
          errors.push(`${ns}: "${key}" exists in ${other} but not in ${base}`);
    }

    // A key that is plural in any locale must carry every CLDR form in each locale.
    const plural = new Set(
      Object.values(keys).flatMap((m) =>
        [...m].filter(([, forms]) => forms.size).map(([key]) => key),
      ),
    );
    for (const [locale, map] of Object.entries(keys)) {
      const required = pluralForms(locale);
      for (const key of plural) {
        const forms = map.get(key);
        if (!forms) continue; // already reported as missing
        const missing = required.filter((f) => !forms.has(f));
        if (missing.length)
          errors.push(
            `${ns}: "${key}" in ${locale} lacks plural form(s) ${missing.join(", ")}`,
          );
      }
    }
  }
  return { errors, warnings };
}

/** Reads every `<locale>/<namespace>.json` under the translations folder. */
export function load(root = ROOT, locales = LOCALES) {
  const dir = join(root, TRANSLATIONS);
  return Object.fromEntries(
    locales.map((locale) => [
      locale,
      Object.fromEntries(
        readdirSync(join(dir, locale))
          .filter((file) => file.endsWith(".json"))
          .map((file) => [
            file.replace(/\.json$/, ""),
            JSON.parse(readFileSync(join(dir, locale, file), "utf8")),
          ]),
      ),
    ]),
  );
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  const { errors, warnings } = check(load());
  for (const w of warnings) console.warn(`warning: ${w}`);
  for (const e of errors) console.error(`error: ${e}`);
  if (errors.length) {
    console.error(`i18n-check: ${errors.length} error(s)`);
    process.exit(1);
  }
  console.log(`i18n-check: ok (${warnings.length} glossary warning(s))`);
}
