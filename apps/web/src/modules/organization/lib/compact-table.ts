/** Below this many rows a table is short enough to read whole (#292). */
export const COMPACT_TABLE_ROWS = 10;

interface TableChromeInput {
  /** Rows the query matched (all pages). */
  readonly total: number;
  /** Filters applied now, the search included. */
  readonly filterCount: number;
}

interface TableChrome {
  readonly showToolbar: boolean;
  readonly showPagination: boolean;
}

/**
 * Short tables drop their pagination and filters. The filters stay while one
 * is applied, so it can still be cleared. The smallest page size is 10, so a
 * table under 10 rows always fits on one page.
 */
export function getTableChrome({
  total,
  filterCount,
}: TableChromeInput): TableChrome {
  const isShort = total < COMPACT_TABLE_ROWS;
  return {
    showToolbar: !isShort || filterCount > 0,
    showPagination: !isShort,
  };
}
