import { describe, expect, it } from "vitest";

import { countChangedFilters, getTableChrome } from "./compact-table";

describe("getTableChrome", () => {
  it("hides pagination and filters below 10 rows", () => {
    expect(getTableChrome({ total: 3, filterCount: 0 })).toEqual({
      showToolbar: false,
      showPagination: false,
    });
    expect(getTableChrome({ total: 9, filterCount: 0 })).toEqual({
      showToolbar: false,
      showPagination: false,
    });
  });

  it("shows them from 10 rows", () => {
    expect(getTableChrome({ total: 10, filterCount: 0 })).toEqual({
      showToolbar: true,
      showPagination: true,
    });
  });

  it("keeps the filters while one is applied, so it can be cleared", () => {
    expect(getTableChrome({ total: 2, filterCount: 1 })).toEqual({
      showToolbar: true,
      showPagination: false,
    });
  });
});

describe("countChangedFilters", () => {
  const initial = [{ id: "status", value: ["pending"] }];

  it("ignores filters left at their default", () => {
    expect(countChangedFilters(initial, initial)).toBe(0);
    expect(
      countChangedFilters([{ id: "status", value: ["pending"] }], initial),
    ).toBe(0);
    expect(countChangedFilters([], initial)).toBe(0);
  });

  it("counts filters changed from or added to the defaults", () => {
    expect(
      countChangedFilters([{ id: "status", value: ["expired"] }], initial),
    ).toBe(1);
    expect(
      countChangedFilters(
        [...initial, { id: "email", value: "a@b.co" }],
        initial,
      ),
    ).toBe(1);
  });

  it("counts every filter when there are no defaults", () => {
    expect(countChangedFilters([{ id: "role", value: ["admin"] }])).toBe(1);
  });
});
