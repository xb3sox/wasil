import { describe, expect, it } from "vitest";

import { DEFAULT_TIME_ZONE } from "../../constants";
import { isValidTimeZone, resolveTimeZone } from "../time-zone";

describe("isValidTimeZone", () => {
  it.each([
    ["Asia/Riyadh", true],
    ["Europe/London", true],
    ["UTC", true],
    ["Mars/Olympus", false],
    ["", false],
  ])("%s → %s", (zone, expected) => {
    expect(isValidTimeZone(zone)).toBe(expected);
  });
});

describe("resolveTimeZone", () => {
  it("keeps a valid zone", () => {
    expect(resolveTimeZone("Asia/Dubai")).toBe("Asia/Dubai");
  });

  it("falls back for empty, missing or invalid zones", () => {
    expect(resolveTimeZone(null, "Africa/Cairo")).toBe("Africa/Cairo");
    expect(resolveTimeZone(undefined, "Africa/Cairo")).toBe("Africa/Cairo");
    expect(resolveTimeZone("  ", "Africa/Cairo")).toBe("Africa/Cairo");
    expect(resolveTimeZone("Mars/Olympus", "Africa/Cairo")).toBe(
      "Africa/Cairo",
    );
  });

  it("uses the platform default when the fallback is invalid too", () => {
    expect(resolveTimeZone(null)).toBe(DEFAULT_TIME_ZONE);
    expect(resolveTimeZone("bad", "worse")).toBe(DEFAULT_TIME_ZONE);
  });
});
