import * as React from "react";
import { Heading, Preview, Text } from "react-email";

import { getTranslation } from "@workspace/i18n/server";

import { Layout } from "./_components/layout/layout";

import type { CommonEmailProps, EmailTemplate, EmailVariables } from "../types";

type Props = EmailVariables[typeof EmailTemplate.APPOINTMENT_NOTICE] &
  CommonEmailProps;

/**
 * A customer notice for a staff action on an appointment request (issue
 * #145). The body is the same translated text the conversation stores.
 */
export const AppointmentNotice = async ({ body, locale }: Props) => {
  const { t, i18n } = await getTranslation({ locale, ns: "common" });
  const dir = i18n.dir(i18n.language);

  return (
    <Layout locale={i18n.language}>
      <Preview>{body}</Preview>
      <Heading dir={dir} className="leading-tight tracking-tight">
        {t("appointmentNotice.email.subject")}
      </Heading>
      <Text dir={dir}>{body}</Text>
    </Layout>
  );
};

AppointmentNotice.subject = async ({ locale }: CommonEmailProps) => {
  const { t } = await getTranslation({ locale, ns: "common" });
  return t("appointmentNotice.email.subject");
};

AppointmentNotice.PreviewProps = {
  body: "Your appointment is confirmed for Thursday, 3 January 2030 at 1:30 AM (Arabia Standard Time).",
  locale: "en",
};

export default AppointmentNotice;
