import { notFound, redirect } from "next/navigation";

import { getTaxInvoiceResponseSchema } from "@workspace/api/schema";
import { handle } from "@workspace/api/utils";
import { buttonVariants } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { api } from "~/lib/api/server";
import { getOrganization, getSession } from "~/lib/auth/server";
import { getLocale, getTranslation } from "~/lib/i18n";
import { InvoiceDocument } from "~/modules/billing/invoices/invoice-document";
import { PrintButton } from "~/modules/billing/invoices/print-button";
import { TurboLink } from "~/modules/common/turbo-link";

import type { Metadata } from "next";

/** Private document: never indexed; rendered per request with the session. */
export const generateMetadata = async (): Promise<Metadata> => {
  const { t } = await getTranslation({ ns: "billing" });
  return {
    title: t("invoice.document.title"),
    robots: { index: false, follow: false, nocache: true },
  };
};

/**
 * Printable tax invoice. Outside the dashboard shell so it prints clean.
 * Access is decided by the API (owner/admin of the workspace that bought
 * it, tenant-checked); anything else reads as not found.
 */
export default async function InvoicePage({
  params,
}: {
  params: Promise<{ organization: string; invoiceId: string }>;
}) {
  const { organization, invoiceId } = await params;
  const session = await getSession();
  if (!session?.user) return redirect(pathsConfig.auth.login);

  const activeOrganization = await getOrganization({ slug: organization });
  if (!activeOrganization) return notFound();

  const detail = await handle(api.billing.invoices[":invoiceId"].$get, {
    schema: getTaxInvoiceResponseSchema,
    throwOnError: false,
  })({
    param: { invoiceId },
    query: { referenceId: activeOrganization.id },
  });
  if (!detail) return notFound();

  // The page's own locale last: getTranslation also sets request-wide
  // formatting locale state.
  const locale = await getLocale();
  const other = locale === "ar" ? "en" : "ar";
  const second = await getTranslation({ locale: other, ns: "billing" });
  const first = await getTranslation({ locale, ns: "billing" });
  const labels =
    locale === "ar"
      ? { ar: first.t, en: second.t }
      : { ar: second.t, en: first.t };

  return (
    <main className="bg-muted/30 min-h-svh px-4 py-6 sm:py-10 print:bg-white print:p-0">
      <div className="mx-auto mb-4 flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 print:hidden">
        <TurboLink
          href={
            pathsConfig.dashboard.organization(organization).settings.billing
          }
          className={buttonVariants({ variant: "ghost" })}
        >
          <Icons.ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden />
          <span>{first.t("invoice.document.back")}</span>
        </TurboLink>
        <PrintButton label={first.t("invoice.document.print")} />
      </div>
      <InvoiceDocument detail={detail} labels={labels} />
    </main>
  );
}
