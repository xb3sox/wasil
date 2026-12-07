/**
 * Unpaid renewal notices (issue #378). A Moyasar renewal still unpaid
 * `warnAfterMs` (day 5) after its period ended warns the workspace's billing
 * owners; unpaid at the end of the grace (day 7) the renewal pass downgrades
 * the workspace to Free, cancels the invoice and tells them. The renewal pass
 * calls each at most once per renewal.
 */
import { isEmailConfigured, sendEmail } from "@workspace/email/server";
import { config as i18nConfig, formatDate } from "@workspace/i18n";
import { logger } from "@workspace/shared/logger";

import {
  billingPageUrl,
  billingRecipients,
  formatAmount,
} from "./price-change";

import type { RenewalDowngradeNotice } from "@workspace/billing-web/moyasar";
import type { EmailVariables } from "@workspace/email";

type DowngradeEmail =
  | {
      to: string;
      locale: string;
      template: "renewal-overdue";
      variables: EmailVariables["renewal-overdue"];
    }
  | {
      to: string;
      locale: string;
      template: "plan-downgraded";
      variables: EmailVariables["plan-downgraded"];
    };

export interface DowngradeNoticeDependencies {
  /** Defaults to the mail provider. */
  send?: (email: DowngradeEmail) => Promise<void>;
  /** Defaults to `isEmailConfigured`. */
  isConfigured?: () => boolean;
}

const sendTemplate = async (email: DowngradeEmail) => {
  await sendEmail(email);
};

const notify = async (
  notice: RenewalDowngradeNotice,
  build: (url: string, locale: string, to: string) => DowngradeEmail,
  {
    send = sendTemplate,
    isConfigured = isEmailConfigured,
  }: DowngradeNoticeDependencies,
) => {
  if (!isConfigured()) {
    logger.warn(
      `[billing] email is not configured; downgrade notice for ${notice.referenceId} not sent`,
    );
    return;
  }
  const url =
    (await billingPageUrl(notice.referenceId)) ?? notice.invoiceUrl ?? null;
  if (!url) {
    logger.warn(
      `[billing] no billing URL; downgrade notice for ${notice.referenceId} not sent`,
    );
    return;
  }
  const locale = i18nConfig.defaultLocale;
  for (const to of await billingRecipients(notice.referenceId)) {
    await send(build(url, locale, to));
  }
};

/** Day 5: the renewal is unpaid; pay it before the downgrade date. */
export const notifyDowngradeWarning = (
  notice: RenewalDowngradeNotice,
  dependencies: DowngradeNoticeDependencies = {},
): Promise<void> =>
  notify(
    notice,
    (url, locale, to) => ({
      to,
      locale,
      template: "renewal-overdue",
      variables: {
        url,
        amount: formatAmount(notice.amount, notice.currency),
        downgradesOn: formatDate(notice.downgradesAt, locale),
      },
    }),
    dependencies,
  );

/** Day 7: the workspace was downgraded to Free. */
export const notifyDowngrade = (
  notice: RenewalDowngradeNotice,
  dependencies: DowngradeNoticeDependencies = {},
): Promise<void> =>
  notify(
    notice,
    (url, locale, to) => ({
      to,
      locale,
      template: "plan-downgraded",
      variables: { url },
    }),
    dependencies,
  );
