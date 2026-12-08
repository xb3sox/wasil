import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Issue #128: the onboarding copy. Home's setup checklist has five steps plus
 * WhatsApp as an optional one, and every error the new-agent flow and Home
 * show says what happened and what to do next (two sentences at least), in
 * both languages.
 */

type Tree = { [key: string]: string | Tree };

const LOCALES = ["en", "ar"] as const;

const dashboard = (locale: string): Tree =>
  JSON.parse(
    readFileSync(join(__dirname, locale, "dashboard.json"), "utf8"),
  ) as Tree;

const at = (tree: Tree, path: string): Tree | string => {
  let node: Tree | string = tree;
  for (const key of path.split(".")) {
    if (typeof node === "string" || !(key in node)) {
      throw new Error(`missing ${path}`);
    }
    node = node[key]!;
  }
  return node;
};

const strings = (node: Tree | string): string[] =>
  typeof node === "string" ? [node] : Object.values(node).flatMap(strings);

/** Sentences end with . ! ? or the Arabic ؟ (placeholders do not count). */
const sentences = (value: string) =>
  value
    .replace(/\{\{[^}]*\}\}/g, "x")
    .split(/[.!?؟](?:\s|$)/)
    .filter((part) => part.trim()).length;

const ERROR_GROUPS = [
  "agents.create.errors",
  "agents.sources.reason",
  "home.error.description",
  "analytics.error.description",
];

describe("onboarding copy (#128)", () => {
  it.each(LOCALES)("%s: five setup steps, then WhatsApp", (locale) => {
    const setup = at(dashboard(locale), "home.setup") as Tree;
    const steps = [
      "create",
      "knowledge",
      "preview",
      "live",
      "conversation",
      "whatsapp",
    ];
    expect(
      steps.filter((step) => typeof at(setup, `${step}.title`) !== "string"),
    ).toEqual([]);
    expect(setup.optional).toEqual(expect.any(String));
  });

  it("keeps Latin letters out of the Arabic setup steps", () => {
    const latin = strings(at(dashboard("ar"), "home.setup")).filter((value) =>
      /[A-Za-z]/.test(value.replace(/\{\{[^}]*\}\}/g, "")),
    );
    expect(latin).toEqual([]);
  });

  it.each(LOCALES)(
    "%s: every onboarding error says what to do next",
    (locale) => {
      const tree = dashboard(locale);
      const short = ERROR_GROUPS.flatMap((group) =>
        strings(at(tree, group)).filter((value) => sentences(value) < 2),
      );
      expect(short).toEqual([]);
    },
  );
});
