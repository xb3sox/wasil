import { describe, expect, it } from "vitest";

import {
  dayRangeToIso,
  formatDateTime,
  fromZonedInputValue,
  timeZoneLabel,
  toZonedInputValue,
} from "./format";

describe("formatDateTime", () => {
  it("formats in the requested zone and locale", () => {
    const out = formatDateTime("2026-12-03T13:30:00Z", "en", "Asia/Riyadh");
    expect(out).toContain("4:30");
    expect(out).toContain("PM");
  });

  it("ignores an unknown time zone instead of throwing", () => {
    expect(() =>
      formatDateTime("2026-12-03T13:30:00Z", "en", "Mars/Base"),
    ).not.toThrow();
  });

  it("uses Arabic month names for the ar locale", () => {
    expect(formatDateTime("2026-12-03T13:30:00Z", "ar", "Asia/Riyadh")).toMatch(
      /[؀-ۿ]/,
    );
  });
});

describe("timeZoneLabel", () => {
  it("names the place, not the raw zone id", () => {
    const label = timeZoneLabel("Asia/Riyadh", "en");
    expect(label).not.toContain("Asia/Riyadh");
    expect(label).toContain("Saudi Arabia");
    expect(label).toContain("GMT+3");
  });

  it("localizes the place name", () => {
    expect(timeZoneLabel("Asia/Riyadh", "ar")).toMatch(/السعودية/);
  });

  it("falls back to the city when the locale only has an abbreviation", () => {
    // English names New York "ET": show the city instead.
    expect(timeZoneLabel("America/New_York", "en")).toMatch(/^New York /);
  });

  it("keeps zones with the same offset apart", () => {
    expect(timeZoneLabel("Asia/Riyadh", "en")).not.toBe(
      timeZoneLabel("Asia/Kuwait", "en"),
    );
  });

  it("falls back to the id for an unknown zone", () => {
    expect(timeZoneLabel("Mars/Base", "en")).toBe("Mars/Base");
  });
});

describe("zoned datetime-local values", () => {
  it("round-trips an instant through the zone", () => {
    const iso = "2026-12-03T13:30:00.000Z";
    const input = toZonedInputValue(iso, "Asia/Riyadh");
    expect(input).toBe("2026-12-03T16:30");
    expect(fromZonedInputValue(input, "Asia/Riyadh")).toBe(iso);
  });

  it("reads wall-clock time in zones with DST", () => {
    // New York is UTC-5 in winter and UTC-4 in summer.
    expect(fromZonedInputValue("2026-01-15T09:00", "America/New_York")).toBe(
      "2026-01-15T14:00:00.000Z",
    );
    expect(fromZonedInputValue("2026-07-15T09:00", "America/New_York")).toBe(
      "2026-07-15T13:00:00.000Z",
    );
  });

  it("rejects a wall time that the clocks skip and takes the first of a repeated one", () => {
    // New York, 2026-03-08: 02:00 jumps to 03:00. 2026-11-01: 02:00 goes back to 01:00.
    expect(
      fromZonedInputValue("2026-03-08T02:30", "America/New_York"),
    ).toBeNull();
    expect(fromZonedInputValue("2026-03-08T03:30", "America/New_York")).toBe(
      "2026-03-08T07:30:00.000Z",
    );
    expect(fromZonedInputValue("2026-11-01T01:30", "America/New_York")).toBe(
      "2026-11-01T05:30:00.000Z",
    );
  });

  it("returns null for empty or invalid input", () => {
    expect(fromZonedInputValue("", "Asia/Riyadh")).toBeNull();
    expect(fromZonedInputValue("2026-12-03", "Asia/Riyadh")).toBeNull();
    expect(fromZonedInputValue("2026-12-03T16:30", "Mars/Base")).toBeNull();
  });
});

describe("dayRangeToIso", () => {
  it("makes the end day exclusive so a single day is covered", () => {
    const range = dayRangeToIso("2026-12-03", "2026-12-03");
    expect(range.from).toBeDefined();
    expect(range.to).toBeDefined();
    expect(
      new Date(range.to!).getTime() - new Date(range.from!).getTime(),
    ).toBe(24 * 60 * 60 * 1000);
  });

  it("leaves unset ends out", () => {
    expect(dayRangeToIso("", "")).toEqual({});
    expect(Object.keys(dayRangeToIso("2026-12-03", ""))).toEqual(["from"]);
  });
});
