/** Below this many rows a table is short enough to read whole (#292). */
export const COMPACT_TABLE_ROWS = 10;

interface TableChromeInput {
  /** Rows the query matched (all pages). */
  readonly total: number;
  /** Filters the user applied, the search included; defaults excluded. */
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

interface ColumnFilterLike {
  readonly id: string;
  readonly value: unknown;
}

/**
 * Counts the filters the user changed from the table's defaults. A default
 * filter (invitations start on status "pending") does not count, so a short
 * table still drops its toolbar; changing or adding a filter does count.
 */
export function countChangedFilters(
  current: readonly ColumnFilterLike[],
  initial: readonly ColumnFilterLike[] = [],
): number {
  return current.filter((filter) => {
    const base = initial.find(({ id }) => id === filter.id);
    return !base || JSON.stringify(base.value) !== JSON.stringify(filter.value);
  }).length;
}
