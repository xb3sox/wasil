"use client";

import { pickBy } from "@workspace/shared/utils";
import { DataTable } from "@workspace/ui-web/data-table/data-table";
import { DataTableSkeleton } from "@workspace/ui-web/data-table/data-table-skeleton";
import { DataTableToolbar } from "@workspace/ui-web/data-table/data-table-toolbar";

import { useDataTable } from "~/modules/common/hooks/use-data-table";
import { organization } from "~/modules/organization/lib/api";
import { getTableChrome } from "~/modules/organization/lib/compact-table";

import { useColumns } from "./columns";

interface MembersDataTableProps {
  readonly organizationId: string;
}

export const MembersDataTable = ({ organizationId }: MembersDataTableProps) => {
  const columns = useColumns();
  const { table, query } = useDataTable({
    persistance: "local",
    columns,
    initialState: {
      sorting: [
        {
          id: "user.name",
          desc: false,
        },
      ],
      columnVisibility: {
        q: false,
      },
    },
    enableRowSelection: false,
    query: ({ page, perPage, sorting, filters }) =>
      organization.queries.members.getAll({
        id: organizationId,
        page: page.toString(),
        perPage: perPage.toString(),
        sort: JSON.stringify(sorting),
        ...pickBy(filters, Boolean),
      }),
  });

  if (query.isLoading) {
    return (
      <DataTableSkeleton
        columnCount={5}
        filterCount={3}
        cellWidths={["20rem", "10rem", "7rem", "4rem", "2.5rem"]}
        shrinkZero
      />
    );
  }

  // Under 10 rows the table reads whole: no pagination, no filters (#292).
  const chrome = getTableChrome({
    total: query.data?.total ?? 0,
    filterCount: table.state.columnFilters.length,
  });

  return (
    <div className="flex w-full flex-col gap-2">
      {chrome.showToolbar ? <DataTableToolbar table={table} /> : null}
      <DataTable table={table} hidePagination={!chrome.showPagination} />
    </div>
  );
};
