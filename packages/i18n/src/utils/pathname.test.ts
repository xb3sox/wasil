import { describe, expect, it } from "vitest";

import { getPathname, hasLocalePrefix } from ".";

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
