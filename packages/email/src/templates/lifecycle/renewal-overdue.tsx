import * as React from "react";

import { getTranslation } from "@workspace/i18n/server";

import { LifecycleEmail } from "../_components/lifecycle-email";

import type {
  CommonEmailProps,
  EmailTemplate,
  EmailVariables,
} from "../../types";

type Props = EmailVariables[typeof EmailTemplate.RENEWAL_OVERDUE] &
  CommonEmailProps;

export const RenewalOverdue = async ({
  url,
  amount,
  downgradesOn,
  locale,
}: Props) => {
  const { t, i18n } = await getTranslation({ locale, ns: "common" });

  return (
    <LifecycleEmail
      locale={i18n.language}
      url={url}
      preview={t("lifecycleEmail.renewalOverdue.preview")}
      heading={t("lifecycleEmail.renewalOverdue.heading")}
      body={t("lifecycleEmail.renewalOverdue.body", {
        amount,
        date: downgradesOn,
      })}
      cta={t("lifecycleEmail.renewalOverdue.cta")}
    />
  );
};

RenewalOverdue.subject = async ({ locale }: CommonEmailProps) => {
  const { t } = await getTranslation({ locale, ns: "common" });
  return t("lifecycleEmail.renewalOverdue.subject");
};

RenewalOverdue.PreviewProps = {
  url: "http://localhost:3000/dashboard/billing",
  amount: "99.00 SAR",
  downgradesOn: "12 يناير 2027",
  locale: "ar",
};

export default RenewalOverdue;
