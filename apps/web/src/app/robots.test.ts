import { describe, expect, it, vi } from "vitest";

import robots from "./robots";

// The robots route imports the app env; this test needs rules, not config.
vi.hoisted(() => {
  process.env.SKIP_ENV_VALIDATION = "1";
  process.env.URL ??= "http://localhost:3000";
  process.env.NEXT_PUBLIC_URL ??= "http://localhost:3000";
});

vi.mock("next/root-params", () => ({ locale: () => Promise.resolve("en") }));

describe("robots", () => {
  const { rules } = robots();
  const disallow = [rules].flat().flatMap((rule) => rule.disallow ?? []);

  it.each(["/dashboard", "/chat", "/admin", "/auth"])(
    "keeps %s out of crawlers in every language",
    (path) => {
      expect(disallow).toContain(path);
      for (const locale of ["ar", "en"]) {
        expect(disallow).toContain(`/${locale}${path}`);
      }
    },
  );

  it("keeps the API out of crawlers", () => {
    expect(disallow).toContain("/api");
  });
});
