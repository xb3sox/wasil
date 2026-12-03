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

const PLURAL_FORMS = ["zero", "one", "two", "few", "many", "other"];

/** `path -> { form -> value }`; non-plural keys use the form "". */
const flatten = (
  tree: Tree,
  prefix = "",
  out = new Map<string, Record<string, string>>(),
) => {
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value !== "string") {
      flatten(value, `${prefix}${key}.`, out);
      continue;
    }
    const form = key.match(PLURAL_SUFFIX)?.[1] ?? "";
    const path = `${prefix}${key.replace(PLURAL_SUFFIX, "")}`;
    out.set(path, { ...out.get(path), [form]: value });
  }
  return out;
};

/** Interpolation variables and rich-text tags used in the given strings. */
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

    it("keeps placeholders and rich-text tags", () => {
      for (const [key, forms] of en) {
        const arForms = ar.get(key) ?? {};
        // Non-plural keys and the `other` form always carry every token;
        // the other plural forms may spell a count out in words.
        const required = forms.other ?? forms[""];
        const arRequired = arForms.other ?? arForms[""];
        expect({ key, tokens: tokens([arRequired ?? ""]) }).toEqual({
          key,
          tokens: tokens([required ?? ""]),
        });
      }
    });

    it("uses all six Arabic plural forms for plural keys and plain keys otherwise", () => {
      for (const [key, forms] of en) {
        // Plural keys need all six Arabic forms; plain keys must stay plain so
        // lookups without `count` still resolve.
        const expected = "other" in forms ? [...PLURAL_FORMS].sort() : [""];
        expect({ key, forms: Object.keys(ar.get(key) ?? {}).sort() }).toEqual({
          key,
          forms: expected,
        });
      }
    });

    it("has no empty Arabic values", () => {
      for (const [key, forms] of ar) {
        expect({
          key,
          empty: Object.values(forms).some((v) => v.trim() === ""),
        }).toEqual({
          key,
          empty: false,
        });
      }
    });

    // A non-UTF-8 write turns every Arabic letter into "?".
    it("has no Arabic values mangled into question marks", () => {
      for (const [key, forms] of ar) {
        expect({
          key,
          mangled: Object.values(forms).some((v) => v.includes("???")),
        }).toEqual({ key, mangled: false });
      }
    });
  });
});
