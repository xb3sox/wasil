import * as React from "react";

import { getTranslation } from "@workspace/i18n/server";

import { LifecycleEmail } from "../_components/lifecycle-email";

import type {
  CommonEmailProps,
  EmailTemplate,
  EmailVariables,
} from "../../types";

type Props = EmailVariables[typeof EmailTemplate.QUOTA_REACHED] &
  CommonEmailProps;

export const QuotaReached = async ({ url, locale }: Props) => {
  const { t, i18n } = await getTranslation({ locale, ns: "common" });

  return (
    <LifecycleEmail
      locale={i18n.language}
      url={url}
      preview={t("lifecycleEmail.quotaReached.preview")}
      heading={t("lifecycleEmail.quotaReached.heading")}
      body={t("lifecycleEmail.quotaReached.body")}
      cta={t("lifecycleEmail.quotaReached.cta")}
    />
  );
};

QuotaReached.subject = async ({ locale }: CommonEmailProps) => {
  const { t } = await getTranslation({ locale, ns: "common" });
  return t("lifecycleEmail.quotaReached.subject");
};

QuotaReached.PreviewProps = {
  url: "http://localhost:3000/dashboard/billing",
  locale: "ar",
};

export default QuotaReached;
