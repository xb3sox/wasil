import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { config } from "../config";

/**
 * Ported from the legacy app (`tests/unit/i18n-numerals.test.ts`, issue #78).
 * The product uses Latin digits in every language, so Arabic translations
 * must never embed Arabic-Indic (U+0660-0669) or Eastern Arabic-Indic
 * (U+06F0-06F9) digits; mixing numeral systems reads as broken.
 */

const NON_LATIN_DIGITS = /[٠-٩۰-۹]/;

type Tree = { [key: string]: string | Tree };

const collect = (tree: Tree, prefix = ""): { key: string; value: string }[] =>
  Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "string"
      ? [{ key: `${prefix}${key}`, value }]
      : collect(value, `${prefix}${key}.`),
  );

describe("i18n numerals", () => {
  for (const namespace of config.namespaces) {
    it(`ar/${namespace}: values use Latin digits, not Arabic-Indic`, () => {
      const tree = JSON.parse(
        readFileSync(join(__dirname, "ar", `${namespace}.json`), "utf8"),
      ) as Tree;
      const offenders = collect(tree)
        .filter(({ value }) => NON_LATIN_DIGITS.test(value))
        .map(({ key, value }) => `${key} = "${value}"`);
      expect(offenders).toEqual([]);
    });
  }
});
