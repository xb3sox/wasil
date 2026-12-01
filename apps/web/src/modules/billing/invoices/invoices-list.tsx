"use client";

import { useTranslation } from "@workspace/i18n";
import { buttonVariants } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui-web/table";

import { pathsConfig } from "~/config/paths";
import {
  SettingsCard,
  SettingsCardContent,
  SettingsCardDescription,
  SettingsCardHeader,
  SettingsCardTitle,
} from "~/modules/common/layout/dashboard/settings-card";
import { TurboLink } from "~/modules/common/turbo-link";

import { formatSar, riyadhDate } from "./format";

import type { TaxInvoiceListItem } from "@workspace/api/schema";

/**
 * The workspace's tax invoices. Rendered only for owners and admins; the
 * rows are resolved on the server and passed in.
 */
export const InvoicesList = ({
  invoices,
  organizationSlug,
}: {
  invoices: TaxInvoiceListItem[];
  organizationSlug: string;
}) => {
  const { t } = useTranslation("billing");

  return (
    <SettingsCard data-testid="billing-invoices">
      <SettingsCardHeader>
        <SettingsCardTitle>{t("invoice.list.title")}</SettingsCardTitle>
        <SettingsCardDescription>
          {t("invoice.list.description")}
        </SettingsCardDescription>
      </SettingsCardHeader>

      <SettingsCardContent className="bg-card rounded-lg border">
        {invoices.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-6">
                  {t("invoice.list.number")}
                </TableHead>
                <TableHead>{t("invoice.list.date")}</TableHead>
                <TableHead className="text-end">
                  {t("invoice.list.total")}
                </TableHead>
                <TableHead className="pe-6">
                  <span className="sr-only">{t("invoice.list.view")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.map((invoice) => (
                <TableRow key={invoice.id}>
                  <TableCell className="ps-6 font-medium">
                    <bdi dir="ltr">{invoice.invoiceNumber}</bdi>
                  </TableCell>
                  <TableCell>
                    <bdi dir="ltr">{riyadhDate(invoice.issuedAt)}</bdi>
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    <bdi dir="ltr">
                      {formatSar(invoice.total)} {invoice.currency}
                    </bdi>
                  </TableCell>
                  <TableCell className="pe-6 text-end">
                    <TurboLink
                      href={pathsConfig.invoice(organizationSlug, invoice.id)}
                      className={buttonVariants({
                        variant: "outline",
                        size: "sm",
                      })}
                      aria-label={t("invoice.list.viewLabel", {
                        number: invoice.invoiceNumber,
                      })}
                    >
                      <span>{t("invoice.list.view")}</span>
                      <Icons.ArrowUpRight className="size-4 rtl:-scale-x-100" />
                    </TurboLink>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p
            className="text-muted-foreground p-6 text-sm"
            data-testid="billing-invoices-empty"
          >
            {t("invoice.list.empty")}
          </p>
        )}
      </SettingsCardContent>
    </SettingsCard>
  );
};
