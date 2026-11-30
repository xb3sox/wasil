import { describe, expect, it } from "vitest";

import { formatRate, formatSar, riyadhDate, riyadhTime } from "./format";

describe("invoice formatting", () => {
  it("shows UTC times in Riyadh (UTC+3), across midnight", () => {
    expect(riyadhDate("2026-11-30T09:08:07Z")).toBe("2026-11-30");
    expect(riyadhTime("2026-11-30T09:08:07Z")).toBe("12:08:07");
    expect(riyadhDate("2026-11-30T22:30:00Z")).toBe("2026-12-01");
    expect(riyadhTime("2026-11-30T22:30:00Z")).toBe("01:30:00");
    expect(riyadhTime("2026-11-30T21:00:00Z")).toBe("00:00:00");
  });

  it("formats halalas exactly", () => {
    expect(formatSar(0)).toBe("0.00");
    expect(formatSar(1)).toBe("0.01");
    expect(formatSar(9_900)).toBe("99.00");
    expect(formatSar(123_456_789)).toBe("1,234,567.89");
  });

  it("formats the VAT rate", () => {
    expect(formatRate(1500)).toBe("15%");
    expect(formatRate(1250)).toBe("12.5%");
  });
});
