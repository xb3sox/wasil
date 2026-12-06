import * as React from "react";

import { getTranslation } from "@workspace/i18n/server";

import { LifecycleEmail } from "../_components/lifecycle-email";

import type {
  CommonEmailProps,
  EmailTemplate,
  EmailVariables,
} from "../../types";

type Props = EmailVariables[typeof EmailTemplate.WELCOME] & CommonEmailProps;

export const Welcome = async ({ url, locale }: Props) => {
  const { t, i18n } = await getTranslation({ locale, ns: "common" });

  return (
    <LifecycleEmail
      locale={i18n.language}
      url={url}
      preview={t("lifecycleEmail.welcome.preview")}
      heading={t("lifecycleEmail.welcome.heading")}
      body={t("lifecycleEmail.welcome.body")}
      cta={t("lifecycleEmail.welcome.cta")}
    />
  );
};

Welcome.subject = async ({ locale }: CommonEmailProps) => {
  const { t } = await getTranslation({ locale, ns: "common" });
  return t("lifecycleEmail.welcome.subject");
};

Welcome.PreviewProps = {
  url: "http://localhost:3000/dashboard",
  locale: "ar",
};

export default Welcome;
