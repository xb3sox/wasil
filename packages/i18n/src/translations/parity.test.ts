import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { config } from "../config";

const ROOT = __dirname;
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;
const TOKEN = /\{\{\s*([\w.]+)\s*\}\}|<\/?([a-zA-Z][\w-]*)>/g;

type Tree = { [key: string]: string | Tree };

const read = (locale: string, namespace: string): Tree =>
  JSON.parse(
    readFileSync(join(ROOT, locale, `${namespace}.json`), "utf8"),
  ) as Tree;

/** Flattens a tree to `path -> value`, merging plural variants into one key. */
const flatten = (
  tree: Tree,
  prefix = "",
  out = new Map<string, string[]>(),
) => {
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === "string") {
      const path = `${prefix}${key.replace(PLURAL_SUFFIX, "")}`;
      out.set(path, [...(out.get(path) ?? []), value]);
    } else {
      flatten(value, `${prefix}${key}.`, out);
    }
  }
  return out;
};

/** Interpolation variables and rich-text tags used across all plural forms. */
const tokens = (values: string[]) =>
  [
    ...new Set(
      values.flatMap((value) =>
        [...value.matchAll(TOKEN)].map((m) => m[1] ?? `<${m[2]}>`),
      ),
    ),
  ].sort();

describe("translation parity (en vs ar)", () => {
  it("has the same namespace files for every locale", () => {
    const files = (locale: string) =>
      readdirSync(join(ROOT, locale))
        .filter((file) => file.endsWith(".json"))
        .map((file) => file.replace(/\.json$/, ""))
        .sort();

    expect(files("ar")).toEqual(files("en"));
    expect(files("en")).toEqual([...config.namespaces].sort());
  });

  describe.each(config.namespaces)("%s", (namespace) => {
    const en = flatten(read("en", namespace));
    const ar = flatten(read("ar", namespace));

    it("has the same keys (ignoring plural suffixes)", () => {
      expect([...ar.keys()].sort()).toEqual([...en.keys()].sort());
    });

    it("keeps interpolation placeholders and rich-text tags", () => {
      for (const [key, values] of en) {
        expect({ key, tokens: tokens(ar.get(key) ?? []) }).toEqual({
          key,
          tokens: tokens(values),
        });
      }
    });

    it("has no empty Arabic values", () => {
      for (const [key, values] of ar) {
        expect({ key, empty: values.some((v) => v.trim() === "") }).toEqual({
          key,
          empty: false,
        });
      }
    });
  });
});
