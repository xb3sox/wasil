import { describe, expect, it } from "vitest";

import { formatBadgeCount } from "./format";

const digits = (n: number, locale: string) =>
  new Intl.NumberFormat(locale).format(n);

describe("formatBadgeCount", () => {
  it("formats through the UI language like the rest of the app", () => {
    expect(formatBadgeCount(3, "en")).toBe("3");
    expect(formatBadgeCount(3, "ar")).toBe(digits(3, "ar"));
  });

  it("caps long queues at 99+", () => {
    expect(formatBadgeCount(99, "en")).toBe("99");
    expect(formatBadgeCount(100, "en")).toBe("99+");
    expect(formatBadgeCount(250, "ar")).toBe(`${digits(99, "ar")}+`);
  });
});
