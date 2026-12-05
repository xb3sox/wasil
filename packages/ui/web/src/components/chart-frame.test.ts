import { describe, expect, it } from "vitest";

import {
  CHART_FRAME_KINDS,
  chartAxisLayout,
  chartSeriesColor,
  createChartNumberFormat,
  hasChartData,
  tooltipCategory,
} from "./chart-frame";

describe("chartAxisLayout", () => {
  it("runs the X axis right to left and puts the Y axis on the right in RTL", () => {
    expect(chartAxisLayout("rtl")).toEqual({
      xReversed: true,
      yOrientation: "right",
    });
  });

  it("keeps the default layout in LTR", () => {
    expect(chartAxisLayout("ltr")).toEqual({
      xReversed: false,
      yOrientation: "left",
    });
  });
});

describe("chart kinds and colors", () => {
  it("exposes only bar, line and area", () => {
    expect(CHART_FRAME_KINDS).toEqual(["bar", "line", "area"]);
  });

  it("maps series to the chart-1..5 tokens", () => {
    expect([0, 1, 2, 3, 4].map(chartSeriesColor)).toEqual([
      "var(--chart-1)",
      "var(--chart-2)",
      "var(--chart-3)",
      "var(--chart-4)",
      "var(--chart-5)",
    ]);
  });
});

describe("createChartNumberFormat", () => {
  it("uses Arabic-Indic digits when the workspace asks for them", () => {
    expect(createChartNumberFormat("ar", "arab").format(1234)).toBe("١٬٢٣٤");
  });

  it("uses Latin digits in Arabic when the workspace asks for them", () => {
    expect(createChartNumberFormat("ar", "latn").format(1234)).toBe("1,234");
  });

  it("follows the locale when no digit setting is given", () => {
    expect(createChartNumberFormat("en").format(1234)).toBe("1,234");
  });

  it("passes extra Intl options through", () => {
    expect(
      createChartNumberFormat("en", "latn", { style: "percent" }).format(0.5),
    ).toBe("50%");
  });
});

describe("hasChartData", () => {
  it("is false for no rows", () => {
    expect(hasChartData([], ["value"])).toBe(false);
  });

  it("is false when every series value is zero or missing", () => {
    expect(
      hasChartData(
        [
          { month: "Jan", value: 0 },
          { month: "Feb", value: null },
          { month: "Mar" },
        ],
        ["value"],
      ),
    ).toBe(false);
  });

  it("is true when any series has a non-zero value", () => {
    expect(
      hasChartData(
        [
          { month: "Jan", a: 0, b: 0 },
          { month: "Feb", a: 0, b: 3 },
        ],
        ["a", "b"],
      ),
    ).toBe(true);
  });
});

describe("tooltipCategory", () => {
  it("returns a numeric category instead of the series label", () => {
    const payload = [{ payload: { year: 2024, conversations: 12 } }];
    expect(tooltipCategory(payload, "year")).toBe(2024);
  });

  it("returns a string category even when it equals a series key", () => {
    const payload = [{ payload: { name: "conversations", conversations: 3 } }];
    expect(tooltipCategory(payload, "name")).toBe("conversations");
  });

  it("returns undefined without a hovered datum", () => {
    expect(tooltipCategory(undefined, "year")).toBeUndefined();
    expect(tooltipCategory([], "year")).toBeUndefined();
  });
});
