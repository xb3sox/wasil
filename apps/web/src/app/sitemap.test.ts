import { describe, expect, it, vi } from "vitest";

import sitemap from "./sitemap";

// Next replaces this module at compile time; the sitemap never reads it.
vi.mock("next/root-params", () => ({ locale: () => Promise.resolve("en") }));

describe("sitemap", () => {
  const urls = sitemap().map(({ url }) => url);

  it("lists the help centre and its articles in Arabic and English", () => {
    for (const locale of ["ar", "en"]) {
      expect(urls.some((url) => url.endsWith(`/${locale}/docs`))).toBe(true);
      expect(
        urls.some((url) => url.endsWith(`/${locale}/docs/embed-widget`)),
      ).toBe(true);
    }
  });
});
