import { describe, expect, it } from "vitest";

import { getTableChrome } from "./compact-table";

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
