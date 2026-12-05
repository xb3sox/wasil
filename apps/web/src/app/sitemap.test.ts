import { describe, expect, it, vi } from "vitest";

import sitemap from "./sitemap";

// The sitemap imports the app env; this test needs routes, not real config.
// Hoisted so it runs before the env module validates on import (CI has no .env).
vi.hoisted(() => {
  process.env.SKIP_ENV_VALIDATION = "1";
  process.env.URL ??= "http://localhost:3000";
  process.env.NEXT_PUBLIC_URL ??= "http://localhost:3000";
});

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

  it("lists the Chatbase comparison and alternatives pages in both languages", () => {
    for (const locale of ["ar", "en"]) {
      for (const path of ["compare/chatbase", "alternatives/chatbase"]) {
        expect(urls.some((url) => url.endsWith(`/${locale}/${path}`))).toBe(
          true,
        );
      }
    }
  });
});
