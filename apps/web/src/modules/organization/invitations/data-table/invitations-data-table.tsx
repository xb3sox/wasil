"use client";

import { InvitationStatus } from "@workspace/auth";
import { pickBy } from "@workspace/shared/utils";
import { DataTable } from "@workspace/ui-web/data-table/data-table";
import { DataTableSkeleton } from "@workspace/ui-web/data-table/data-table-skeleton";
import { DataTableToolbar } from "@workspace/ui-web/data-table/data-table-toolbar";

import { useDataTable } from "~/modules/common/hooks/use-data-table";
import { organization } from "~/modules/organization/lib/api";
import {
  countChangedFilters,
  getTableChrome,
} from "~/modules/organization/lib/compact-table";

import { useColumns } from "./columns";

// The default view, not a user filter: it does not keep the toolbar (#292).
const INITIAL_COLUMN_FILTERS = [
  {
    id: "status",
    value: [InvitationStatus.PENDING],
  },
];

interface InvitationsDataTableProps {
  readonly organizationId: string;
}

export const InvitationsDataTable = ({
  organizationId,
}: InvitationsDataTableProps) => {
  const columns = useColumns();

  const { table, query } = useDataTable({
    persistance: "local",
    columns,
    initialState: {
      sorting: [
        {
          id: "expiresAt",
          desc: true,
        },
      ],
      columnFilters: INITIAL_COLUMN_FILTERS,
    },
    enableRowSelection: false,
    query: ({ page, perPage, sorting, filters }) =>
      organization.queries.invitations.getAll({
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
        filterCount={4}
        cellWidths={["20rem", "5rem", "5rem", "10rem", "2.5rem"]}
        shrinkZero
      />
    );
  }

  // Under 10 rows the table reads whole: no pagination, no filters (#292).
  const chrome = getTableChrome({
    total: query.data?.total ?? 0,
    filterCount: countChangedFilters(
      table.state.columnFilters,
      INITIAL_COLUMN_FILTERS,
    ),
  });

  return (
    <div className="flex flex-col gap-2">
      {chrome.showToolbar ? <DataTableToolbar table={table} /> : null}
      <DataTable table={table} hidePagination={!chrome.showPagination} />
    </div>
  );
};
