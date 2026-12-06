import * as React from "react";

import { getTranslation } from "@workspace/i18n/server";

import { LifecycleEmail } from "../_components/lifecycle-email";

import type {
  CommonEmailProps,
  EmailTemplate,
  EmailVariables,
} from "../../types";

type Props = EmailVariables[typeof EmailTemplate.QUOTA_WARNING] &
  CommonEmailProps;

export const QuotaWarning = async ({ url, used, limit, locale }: Props) => {
  const { t, i18n } = await getTranslation({ locale, ns: "common" });

  return (
    <LifecycleEmail
      locale={i18n.language}
      url={url}
      preview={t("lifecycleEmail.quotaWarning.preview")}
      heading={t("lifecycleEmail.quotaWarning.heading")}
      body={t("lifecycleEmail.quotaWarning.body", { used, limit })}
      cta={t("lifecycleEmail.quotaWarning.cta")}
    />
  );
};

QuotaWarning.subject = async ({ locale }: CommonEmailProps) => {
  const { t } = await getTranslation({ locale, ns: "common" });
  return t("lifecycleEmail.quotaWarning.subject");
};

QuotaWarning.PreviewProps = {
  url: "http://localhost:3000/dashboard/billing",
  used: "800",
  limit: "1,000",
  locale: "ar",
};

export default QuotaWarning;
