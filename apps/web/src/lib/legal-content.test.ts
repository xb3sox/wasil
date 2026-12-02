import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { config } from "@workspace/i18n";

import { pathsConfig } from "~/config/paths";

const contentDir = new URL(
  "../../../../packages/cms/src/collections/legal/content/",
  import.meta.url,
);
const slugs = readdirSync(contentDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

describe("legal content", () => {
  it("has the six launch pages", () => {
    expect(slugs.sort()).toEqual([
      "cookie-policy",
      "data-processing-agreement",
      "privacy-policy",
      "refund-policy",
      "sub-processors",
      "terms-and-conditions",
    ]);
  });

  it.each(slugs)("%s exists in every locale with a status", (slug) => {
    for (const locale of config.locales) {
      const mdx = readFileSync(new URL(`${slug}/${locale}.mdx`, contentDir), {
        encoding: "utf8",
      });
      expect(mdx).toMatch(/^status: (draft|published)$/m);
      // The visible date comes from git history, never from the text.
      expect(mdx).not.toMatch(/^(date|updated|lastUpdated):/m);
    }
  });

  it("links every legal page from the footer", () => {
    const source = readFileSync(
      new URL(
        "../modules/marketing/layout/footer/navigation.tsx",
        import.meta.url,
      ),
      "utf8",
    );
    for (const slug of slugs) {
      expect(source).toContain(`legal("${slug}")`);
    }
    expect(pathsConfig.marketing.legal("x")).toBe("/legal/x");
  });
});
