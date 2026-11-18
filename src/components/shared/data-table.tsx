"use client";
// DataTable — the shadcn "data table" pattern (TanStack Table driving the kit
// Table primitives): sortable headers, optional global search, column
// visibility toggle, rows-per-page + pagination footer, and shared
// loading / error / empty states. Every table in the app renders through this
// component so behavior (sorting, a11y, RTL) stays identical everywhere.
//
// RTL notes: sort/caret icons are direction-neutral glyphs; the pagination
// chevrons are mirrored with rtl:-scale-x-100; column hiding keeps the
// per-surface responsive classes via ColumnMeta th/td so a column can stay
// visible only from a breakpoint without TanStack fighting CSS.

import * as React from "react";
import {
  type ColumnDef,
  type RowData,
  type SortingState,
  type VisibilityState,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { cn } from "@/lib/utils";
import { fmtNumber } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import {
  ButtonGroup,
  ButtonGroupSeparator,
  ButtonGroupText,
} from "@/components/ui/button-group";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Columns3,
  Search,
  SearchX,
  type LucideIcon,
} from "lucide-react";

// Per-column responsive/visual classes ride in `meta` so column defs stay
// declarative (mirrors the responsive `hidden md:table-cell` classes the
// hand-rolled tables used).
declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Extra classes for the <th> (e.g. "hidden md:table-cell", "text-end"). */
    th?: string;
    /** Extra classes for the <td>. */
    td?: string;
    /** Human label used by the column-visibility menu (defaults to column id). */
    label?: string;
  }
}

export interface DataTableProps<TData> {
  columns: ColumnDef<TData, unknown>[];
  data: TData[];
  /** Skeleton rows while the query loads. */
  loading?: boolean;
  /** Error row with retry — show when the backing query errored. */
  error?: string | null;
  onRetry?: () => void;
  /** Empty state copy (shown when `data` itself is empty). */
  emptyTitle: string;
  emptyDescription?: string;
  emptyIcon?: LucideIcon;
  /** Enables the global search input when provided. */
  searchPlaceholder?: string;
  /** Custom controls (FilterChips, selects…) rendered beside the search. */
  toolbar?: React.ReactNode;
  /** Row-level click (e.g. open a detail sheet). Interactive cells should
   *  stop propagation inside their own wrappers. */
  onRowClick?: (row: TData) => void;
  /** Extra classes for every <TableRow> (e.g. "cursor-pointer"). */
  rowClassName?: string;
  initialSorting?: SortingState;
  /** Page size; pass 0 to disable pagination entirely. */
  pageSize?: number;
  stickyHeader?: boolean;
  /** Extra classes on the table scroll wrapper (e.g. "max-h-96 overflow-y-auto"). */
  bodyClassName?: string;
  /** Visually-hidden table caption (a11y). */
  caption?: string;
  /** Note under the table (e.g. the ledger's 50-row cap). */
  footerNote?: React.ReactNode;
  className?: string;
}

const PAGE_SIZES = [10, 20, 50];

export function DataTable<TData>({
  columns,
  data,
  loading = false,
  error = null,
  onRetry,
  emptyTitle,
  emptyDescription,
  emptyIcon: EmptyIcon,
  searchPlaceholder,
  toolbar,
  onRowClick,
  rowClassName,
  initialSorting,
  pageSize = 10,
  stickyHeader = false,
  bodyClassName,
  caption,
  footerNote,
  className,
}: DataTableProps<TData>) {
  const { t, lang } = useI18n();
  const [sorting, setSorting] = React.useState<SortingState>(initialSorting ?? []);
  const [globalFilter, setGlobalFilter] = React.useState("");
  const [columnVisibility, setColumnVisibility] = React.useState<VisibilityState>({});

  // React Compiler skips memoizing this component (imperative API) — safe;
  // TanStack owns its own memoization of row models.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns,
    state: { sorting, globalFilter, columnVisibility },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    onColumnVisibilityChange: setColumnVisibility,
    globalFilterFn: "includesString",
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    ...(pageSize > 0
      ? {
          getPaginationRowModel: getPaginationRowModel(),
          initialState: { pagination: { pageSize } },
        }
      : {}),
  });

  const filteredCount = table.getFilteredRowModel().rows.length;
  const pageCount = table.getPageCount();
  const { pageIndex } = table.getState().pagination;
  const rows = table.getRowModel().rows;
  const columnCount = columns.length;
  const searchable = typeof searchPlaceholder === "string";
  const hasToolbar = searchable || !!toolbar;

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {hasToolbar && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {searchable && (
              <div className="relative min-w-0 flex-1 sm:max-w-64">
                <Search
                  className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  value={globalFilter}
                  onChange={(e) => setGlobalFilter(e.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="h-11 ps-8.5 sm:h-9"
                />
              </div>
            )}
            {toolbar}
          </div>
          {/* Column visibility — hideable columns only */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-11 shrink-0 sm:h-9">
                <Columns3 className="size-4" aria-hidden />
                <span className="sr-only sm:not-sr-only">{t("dt.columns")}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuLabel>{t("dt.columns")}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {table
                .getAllColumns()
                .filter((col) => col.getCanHide() && col.id !== "__actions")
                .map((col) => {
                  // Label: prefer the header-rendered title via meta, else id.
                  const label = (col.columnDef.meta?.label as string) ?? col.id;
                  return (
                    <DropdownMenuCheckboxItem
                      key={col.id}
                      checked={col.getIsVisible()}
                      onCheckedChange={(v) => col.toggleVisibility(!!v)}
                      onSelect={(e) => e.preventDefault()}
                    >
                      <span dir="auto" className="truncate">{label}</span>
                    </DropdownMenuCheckboxItem>
                  );
                })}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}

      <div className={cn("scroll-slim overflow-x-auto rounded-lg border", bodyClassName)}>
        <Table>
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <TableHeader className={cn(stickyHeader && "sticky top-0 z-10 bg-card")}>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id} className="hover:bg-transparent">
                {hg.headers.map((header) => {
                  const canSort = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  return (
                    <TableHead
                      key={header.id}
                      aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}
                      className={header.column.columnDef.meta?.th}
                    >
                      {header.isPlaceholder ? null : canSort ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className="flex items-center gap-1 rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {sorted === "asc" ? (
                            <ArrowUp className="size-3.5 shrink-0 text-primary" aria-hidden />
                          ) : sorted === "desc" ? (
                            <ArrowDown className="size-3.5 shrink-0 text-primary" aria-hidden />
                          ) : (
                            <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground/70" aria-hidden />
                          )}
                        </button>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={`sk-${i}`}>
                  {Array.from({ length: columnCount }).map((_, j) => (
                    <TableCell key={j}>
                      <Skeleton className="h-5 w-full max-w-40" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : error ? (
              <TableRow>
                <TableCell colSpan={columnCount}>
                  <div className="flex items-center justify-between gap-2 py-3 text-sm text-destructive" role="alert">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <AlertTriangle className="size-4 shrink-0" aria-hidden />
                      {error}
                    </span>
                    {onRetry ? (
                      <Button size="sm" variant="outline" onClick={onRetry}>
                        {t("common.retry")}
                      </Button>
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columnCount} className="py-10">
                  {filteredCount === 0 && (globalFilter || sorting.length > 0) && data.length > 0 ? (
                    // Data exists but the current search/sort shows nothing.
                    <div className="flex flex-col items-center gap-1.5 text-center">
                      <SearchX className="size-6 text-muted-foreground" aria-hidden />
                      <p className="text-sm font-medium">{t("dt.noResults")}</p>
                      {globalFilter ? (
                        <Button variant="ghost" size="sm" onClick={() => setGlobalFilter("")}>
                          {t("common.clear")}
                        </Button>
                      ) : null}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-1.5 text-center">
                      {EmptyIcon ? <EmptyIcon className="size-6 text-muted-foreground" aria-hidden /> : null}
                      <p className="text-sm font-medium">{emptyTitle}</p>
                      {emptyDescription ? (
                        <p className="max-w-md text-xs text-muted-foreground">{emptyDescription}</p>
                      ) : null}
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={row.getIsSelected() ? "selected" : undefined}
                  className={cn(onRowClick && "cursor-pointer", rowClassName)}
                  onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} className={cell.column.columnDef.meta?.td}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination footer — hidden while loading/errored/empty; auto-skipped
          when everything fits on one page. */}
      {!loading && !error && filteredCount > 0 && pageSize > 0 && pageCount > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="whitespace-nowrap">{t("dt.rowsPerPage")}</span>
            <Select
              value={String(table.getState().pagination.pageSize)}
              onValueChange={(v) => table.setPageSize(Number(v))}
            >
              <SelectTrigger size="sm" className="w-[4.5rem]" aria-label={t("dt.rowsPerPage")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAGE_SIZES.map((s) => (
                  <SelectItem key={s} value={String(s)}>
                    {fmtNumber(s, lang)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="whitespace-nowrap tabular-nums">
              {t("dt.total", { n: fmtNumber(filteredCount, lang) })}
            </span>
          </div>
          {/* Page indicator + connected prev/next ride in one ButtonGroup
              (kit component) — the separator and mirrored chevrons keep the
              seams on the correct edge in RTL via logical s/e utilities. */}
          <ButtonGroup aria-label={t("dt.pagination")}>
            <ButtonGroupText className="tabular-nums">
              {t("dt.pageOf", { x: fmtNumber(pageIndex + 1, lang), y: fmtNumber(pageCount, lang) })}
            </ButtonGroupText>
            <ButtonGroupSeparator />
            <Button
              variant="outline"
              size="icon"
              className="size-11 sm:size-8"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
              aria-label={t("dt.prev")}
            >
              <ChevronLeft className="rtl:-scale-x-100" aria-hidden />
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="size-11 sm:size-8"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
              aria-label={t("dt.next")}
            >
              <ChevronRight className="rtl:-scale-x-100" aria-hidden />
            </Button>
          </ButtonGroup>
        </div>
      )}

      {footerNote}
    </div>
  );
}
