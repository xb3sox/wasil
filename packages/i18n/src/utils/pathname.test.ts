import { describe, expect, it } from "vitest";

import { getPathname, hasLocalePrefix, localizeHref } from ".";

describe("getPathname", () => {
  it("always prefixes and swaps an existing prefix", () => {
    expect(getPathname({ locale: "en", path: "/" })).toBe("/en");
    expect(getPathname({ locale: "en", path: "/ar" })).toBe("/en");
    expect(getPathname({ locale: "ar", path: "/en/pricing" })).toBe(
      "/ar/pricing",
    );
    expect(getPathname({ locale: "ar", path: "/pricing" })).toBe("/ar/pricing");
    expect(getPathname({ locale: "ar", path: "/en?tab=1" })).toBe("/ar?tab=1");
    expect(getPathname({ locale: "ar", path: "/blog#x" })).toBe("/ar/blog#x");
  });

  it("does not treat lookalike segments as a prefix", () => {
    expect(getPathname({ locale: "en", path: "/enterprise" })).toBe(
      "/en/enterprise",
    );
    expect(hasLocalePrefix("/en?tab=1")).toBe(true);
    expect(hasLocalePrefix("/en#x")).toBe(true);
    expect(hasLocalePrefix("/english")).toBe(false);
  });
});

describe("localizeHref", () => {
  it("prefixes internal app paths with the page locale", () => {
    expect(localizeHref("/", "en")).toBe("/en");
    expect(localizeHref("/dashboard", "ar")).toBe("/ar/dashboard");
    expect(localizeHref("/auth/login?redirectTo=%2Fx", "en")).toBe(
      "/en/auth/login?redirectTo=%2Fx",
    );
  });

  it("leaves external, api, prefixed and unknown-locale hrefs alone", () => {
    expect(localizeHref("https://billing.example.com/p", "en")).toBe(
      "https://billing.example.com/p",
    );
    expect(localizeHref("//cdn.example.com/x", "en")).toBe(
      "//cdn.example.com/x",
    );
    expect(localizeHref("/api/auth", "en")).toBe("/api/auth");
    expect(localizeHref("/en/pricing", "ar")).toBe("/en/pricing");
    expect(localizeHref("/dashboard", "fr")).toBe("/dashboard");
    expect(localizeHref("/dashboard", undefined)).toBe("/dashboard");
    expect(localizeHref("/apis", "en")).toBe("/en/apis");
  });
});
