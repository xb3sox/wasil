import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const translationsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../packages/i18n/src/translations",
);

type Tree = { [key: string]: string | Tree };

const cache = new Map<string, Tree>();

const load = (locale: string, namespace: string): Tree => {
  const file = path.join(translationsDir, locale, `${namespace}.json`);
  let tree = cache.get(file);
  if (!tree) {
    tree = JSON.parse(readFileSync(file, "utf8")) as Tree;
    cache.set(file, tree);
  }
  return tree;
};

/**
 * Text that looks like an untranslated key ("agents.create.title"): any
 * group of these namespaces followed by a dotted key, which is what the app
 * renders for a key missing from the locale.
 */
export const rawKeyPattern = (
  namespaces = ["dashboard", "common", "organization", "auth"],
) => {
  const groups = new Set<string>();
  for (const namespace of namespaces) {
    for (const [key, value] of Object.entries(load("en", namespace))) {
      if (typeof value === "object") groups.add(key);
    }
  }
  return new RegExp(`\\b(?:${[...groups].join("|")})\\.[A-Za-z]\\w*`);
};

/**
 * The app's own copy for a locale, read from the translation files the app
 * ships, so a spec can run the same steps in Arabic and English. A missing
 * key throws: the spec must not quietly look for the key itself.
 */
export const translator =
  (locale: string, namespace = "dashboard") =>
  (key: string, vars: Record<string, string | number> = {}) => {
    const value = key
      .split(".")
      .reduce<string | Tree | undefined>(
        (node, part) => (typeof node === "object" ? node[part] : undefined),
        load(locale, namespace),
      );
    if (typeof value !== "string") {
      throw new Error(`No ${locale} translation for ${namespace}:${key}`);
    }
    return value.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, name: string) =>
      String(vars[name] ?? `{{${name}}}`),
    );
  };
