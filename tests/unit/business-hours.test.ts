import { describe, expect, it } from "vitest";
import {
  businessHoursSchema,
  isWithinBusinessHours,
  localDayMinutes,
  parseBusinessHours,
} from "@/lib/server/business-hours";
import type { BusinessHoursConfig } from "@/lib/types";

/**
 * ISSUE-127 C2 — pure business-hours helpers: window math, midnight-spanning
 * windows, multi-window days and timezone edges (fixed instants + explicit tz,
 * never Date.now()). Day keys follow the Saudi week: "0" = Sunday … "6" =
 * Saturday. Asia/Riyadh is UTC+3 with no DST, so the fixed instants below are
 * stable forever; the New York case crosses a real UTC offset (EDT −4).
 */

const RIYADH = "Asia/Riyadh";

/** Config factory — every day gets the same windows unless overridden. */
function config(
  opts: {
    enabled?: boolean;
    awayMessage?: string;
    days?: Partial<Record<"0" | "1" | "2" | "3" | "4" | "5" | "6", { open: string; close: string }[]>>;
  } = {},
): BusinessHoursConfig {
  return {
    enabled: opts.enabled ?? true,
    ...(opts.awayMessage !== undefined ? { awayMessage: opts.awayMessage } : {}),
    days: opts.days ?? {},
  };
}

/** All seven days share one window list. */
function everyDay(windows: { open: string; close: string }[]) {
  const days: BusinessHoursConfig["days"] = {};
  for (const d of ["0", "1", "2", "3", "4", "5", "6"] as const) days[d] = windows;
  return days;
}

// Fixed instants (UTC) → Asia/Riyadh local:
//  2025-01-15T10:00:00Z = Wed 13:00   2025-01-15T06:00:00Z = Wed 09:00
//  2025-01-15T14:00:00Z = Wed 17:00   2025-01-15T20:00:00Z = Wed 23:00
//  2025-01-15T18:00:00Z = Wed 21:00   2025-01-14T22:00:00Z = Wed 01:00
//  2025-01-15T00:00:00Z = Wed 03:00   2025-01-18T21:30:00Z = Sun 00:30
//  2025-01-18T20:30:00Z = Sat 23:30   2025-06-15T22:30:00Z = Mon 01:30 (NY: Sun 18:30)
const WED_13 = new Date("2025-01-15T10:00:00Z");
const WED_09 = new Date("2025-01-15T06:00:00Z");
const WED_17 = new Date("2025-01-15T14:00:00Z");
const WED_21 = new Date("2025-01-15T18:00:00Z");
const WED_23 = new Date("2025-01-15T20:00:00Z");
const WED_01 = new Date("2025-01-14T22:00:00Z");
const WED_03 = new Date("2025-01-15T00:00:00Z");
const SUN_0030 = new Date("2025-01-18T21:30:00Z");
const SAT_2330 = new Date("2025-01-18T20:30:00Z");
const JUN_NY_SUN = new Date("2025-06-15T22:30:00Z");

describe("businessHoursSchema (PATCH strict shape)", () => {
  it("accepts the full valid shape and preserves it", () => {
    const raw = {
      enabled: true,
      awayMessage: "نغلق الآن",
      days: { "0": [{ open: "09:00", close: "17:00" }], "3": [{ open: "22:00", close: "02:00" }, { open: "10:00", close: "12:00" }] },
    };
    expect(businessHoursSchema.parse(raw)).toEqual(raw);
  });

  it("rejects malformed HH:MM bounds", () => {
    for (const bad of ["9:00", "09:0", "24:00", "09:60", "0900", ""]) {
      expect(
        businessHoursSchema.safeParse({ enabled: true, days: { "0": [{ open: bad, close: "17:00" }] } }).success,
        `open="${bad}"`,
      ).toBe(false);
      expect(
        businessHoursSchema.safeParse({ enabled: true, days: { "0": [{ open: "09:00", close: bad }] } }).success,
        `close="${bad}"`,
      ).toBe(false);
    }
  });

  it("rejects more than 3 windows per day", () => {
    const four = Array.from({ length: 4 }, () => ({ open: "09:00", close: "10:00" }));
    expect(businessHoursSchema.safeParse({ enabled: true, days: { "0": four } }).success).toBe(false);
    expect(businessHoursSchema.safeParse({ enabled: true, days: { "0": four.slice(0, 3) } }).success).toBe(true);
  });

  it("rejects awayMessage over 300 chars, unknown day keys, missing required fields and extra keys", () => {
    expect(
      businessHoursSchema.safeParse({ enabled: true, awayMessage: "x".repeat(301), days: {} }).success,
    ).toBe(false);
    expect(businessHoursSchema.safeParse({ enabled: true, days: { "7": [] } }).success).toBe(false); // ISO-style day 7
    expect(businessHoursSchema.safeParse({ enabled: true, days: { weekday: [] } }).success).toBe(false);
    expect(businessHoursSchema.safeParse({ days: {} }).success).toBe(false); // no enabled
    expect(businessHoursSchema.safeParse({ enabled: true }).success).toBe(false); // no days
    expect(businessHoursSchema.safeParse({ enabled: true, days: {}, extra: 1 }).success).toBe(false); // strict
  });
});

describe("parseBusinessHours (stored JSON → config, fail-open on drift)", () => {
  it("returns null for the always-on default \"{}\", blanks and malformed JSON", () => {
    expect(parseBusinessHours("{}")).toBeNull();
    expect(parseBusinessHours("")).toBeNull();
    expect(parseBusinessHours(null)).toBeNull();
    expect(parseBusinessHours(undefined)).toBeNull();
    expect(parseBusinessHours("{nope")).toBeNull();
    expect(parseBusinessHours("null")).toBeNull();
  });

  it("returns null for shape drift (corrupted rows degrade to always-on)", () => {
    expect(parseBusinessHours(JSON.stringify({ enabled: "yes", days: {} }))).toBeNull();
    expect(parseBusinessHours(JSON.stringify({ enabled: true, days: { "0": [{ open: "9:00", close: "17:00" }] } }))).toBeNull();
    expect(parseBusinessHours(JSON.stringify({ enabled: true, days: {}, awayMessage: 42 }))).toBeNull();
  });

  it("round-trips a valid stored config", () => {
    const stored = JSON.stringify({ enabled: true, awayMessage: "سنعود صباحًا", days: { "2": [{ open: "08:30", close: "13:00" }] } });
    expect(parseBusinessHours(stored)).toEqual({
      enabled: true,
      awayMessage: "سنعود صباحًا",
      days: { "2": [{ open: "08:30", close: "13:00" }] },
    });
  });
});

describe("isWithinBusinessHours — window math (Asia/Riyadh)", () => {
  it("a disabled config is always within hours (always-on default)", () => {
    expect(isWithinBusinessHours(config({ enabled: false }), WED_13, RIYADH)).toBe(true);
  });

  it("an enabled schedule with no windows at all is always outside", () => {
    expect(isWithinBusinessHours(config(), WED_13, RIYADH)).toBe(false);
  });

  it("matches inside a plain window and misses outside it", () => {
    const days = { "3": [{ open: "09:00", close: "17:00" }] }; // Wednesday
    expect(isWithinBusinessHours(config({ days }), WED_13, RIYADH)).toBe(true);
    expect(isWithinBusinessHours(config({ days: { "3": [{ open: "14:00", close: "18:00" }] } }), WED_13, RIYADH)).toBe(false);
    // Same clock time on another weekday is NOT covered — day keys matter.
    expect(isWithinBusinessHours(config({ days }), SUN_0030, RIYADH)).toBe(false);
  });

  it("open bound is inclusive, close bound is exclusive", () => {
    const days = { "3": [{ open: "09:00", close: "17:00" }] };
    expect(isWithinBusinessHours(config({ days }), WED_09, RIYADH)).toBe(true);
    expect(isWithinBusinessHours(config({ days }), WED_17, RIYADH)).toBe(false);
  });

  it("supports multiple windows per day", () => {
    const days = { "3": [{ open: "09:00", close: "12:00" }, { open: "16:00", close: "20:00" }] };
    expect(isWithinBusinessHours(config({ days }), new Date("2025-01-15T07:00:00Z"), RIYADH)).toBe(true); // 10:00
    expect(isWithinBusinessHours(config({ days }), WED_13, RIYADH)).toBe(false); // 13:00 — lunch gap
    expect(isWithinBusinessHours(config({ days }), WED_17, RIYADH)).toBe(true); // 17:00 — evening window
    expect(isWithinBusinessHours(config({ days }), new Date("2025-01-15T18:00:00Z"), RIYADH)).toBe(false); // 21:00
  });

  it("a zero-length window (open === close) never matches", () => {
    expect(isWithinBusinessHours(config({ days: { "3": [{ open: "09:00", close: "09:00" }] } }), WED_09, RIYADH)).toBe(false);
  });

  it("overnight window covers the same day's late hours (close < open)", () => {
    const days = { "3": [{ open: "22:00", close: "02:00" }] };
    expect(isWithinBusinessHours(config({ days }), WED_23, RIYADH)).toBe(true); // 23:00 Wed
    expect(isWithinBusinessHours(config({ days }), WED_21, RIYADH)).toBe(false); // 21:00 Wed — before opening
  });

  it("overnight window spills past midnight into the NEXT day's early hours", () => {
    const days = { "2": [{ open: "22:00", close: "02:00" }] }; // Tuesday schedule
    expect(isWithinBusinessHours(config({ days }), WED_01, RIYADH)).toBe(true); // Wed 01:00 — covered by Tuesday's spill
    expect(isWithinBusinessHours(config({ days }), WED_03, RIYADH)).toBe(false); // Wed 03:00 — past the spill
  });

  it("Saturday overnight windows wrap into Sunday (week boundary)", () => {
    const days = { "6": [{ open: "23:00", close: "01:00" }] }; // Saturday
    expect(isWithinBusinessHours(config({ days }), SAT_2330, RIYADH)).toBe(true); // Sat 23:30 — today's part
    expect(isWithinBusinessHours(config({ days }), SUN_0030, RIYADH)).toBe(true); // Sun 00:30 — yesterday's spill
    expect(isWithinBusinessHours(config({ days }), new Date("2025-01-18T22:30:00Z"), RIYADH)).toBe(false); // Sun 01:30 — closed
  });

  it("skips windows with unparseable bounds instead of throwing (defense-in-depth)", () => {
    const bad = { "3": [{ open: "09:00", close: "not-a-time" }] } as unknown as BusinessHoursConfig["days"];
    expect(isWithinBusinessHours({ enabled: true, days: bad }, WED_13, RIYADH)).toBe(false);
  });
});

describe("isWithinBusinessHours — timezone edges (fixed instant, tz override)", () => {
  // 2025-06-15T22:30:00Z is Sunday 18:30 in New York (EDT −4) but Monday
  // 01:30 in Riyadh — the same instant must evaluate differently per org tz.
  it("the same instant lands on different weekday/hour per timezone", () => {
    expect(localDayMinutes(JUN_NY_SUN, "America/New_York")).toEqual({ weekday: 0, minutes: 18 * 60 + 30 });
    expect(localDayMinutes(JUN_NY_SUN, RIYADH)).toEqual({ weekday: 1, minutes: 60 + 30 });
  });

  it("a Sunday window covers the instant in New York but not in Riyadh", () => {
    const days = { "0": [{ open: "18:00", close: "19:00" }] };
    expect(isWithinBusinessHours(config({ days }), JUN_NY_SUN, "America/New_York")).toBe(true);
    expect(isWithinBusinessHours(config({ days }), JUN_NY_SUN, RIYADH)).toBe(false);
  });

  it("a Monday window covers the Riyadh reading of the same instant", () => {
    const days = { "1": [{ open: "01:00", close: "02:00" }] };
    expect(isWithinBusinessHours(config({ days }), JUN_NY_SUN, RIYADH)).toBe(true);
    expect(isWithinBusinessHours(config({ days }), JUN_NY_SUN, "America/New_York")).toBe(false);
  });

  it("midnight reads as 00:xx (h23), never 24:xx", () => {
    // 2025-01-14T21:00:00Z = Wednesday 00:00 in Riyadh.
    expect(localDayMinutes(new Date("2025-01-14T21:00:00Z"), RIYADH)).toEqual({ weekday: 3, minutes: 0 });
  });

  it("an unknown timezone string degrades to the product default instead of throwing", () => {
    const days = { "1": [{ open: "01:00", close: "02:00" }] };
    expect(isWithinBusinessHours(config({ days }), JUN_NY_SUN, "Bogus/Zone")).toBe(true); // evaluated as Riyadh
  });

  it("every-day coverage is tz-independent when all days share the window", () => {
    expect(isWithinBusinessHours(config({ days: everyDay([{ open: "00:00", close: "23:59" }]) }), JUN_NY_SUN, RIYADH)).toBe(true);
  });
});
