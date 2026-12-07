import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { config } from "../config";

interface Tree {
  [key: string]: string | Tree;
}

const EMOJI = /\p{Extended_Pictographic}/u;

/** Every `…title` string in a namespace, as `path -> value`. */
const titles = (tree: Tree, prefix = ""): [string, string][] =>
  Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "string"
      ? key === "title"
        ? [[`${prefix}${key}`, value] as [string, string]]
        : []
      : titles(value, `${prefix}${key}.`),
  );

// Auth headings are the first thing a new owner reads: no emoji (#293).
describe.each(config.locales)("auth titles (%s)", (locale) => {
  const tree = JSON.parse(
    readFileSync(join(__dirname, locale, "auth.json"), "utf8"),
  ) as Tree;

  it("contain no emoji", () => {
    const withEmoji = titles(tree).filter(([, value]) => EMOJI.test(value));
    expect(withEmoji).toEqual([]);
  });
});
