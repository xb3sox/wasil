"use client";

import { useEffect } from "react";

import { useTranslation } from "@workspace/i18n";
import { captureException } from "@workspace/monitoring-web";
import { ErrorRetry } from "@workspace/ui-web/error-retry";

/** `error.tsx` body for a dashboard segment: report, explain, retry in place. */
export function SegmentError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const { t } = useTranslation("common");

  useEffect(() => {
    captureException(error);
  }, [error]);

  return (
    <ErrorRetry
      title={t("error.general")}
      description={t("error.apologies")}
      retryLabel={t("tryAgain")}
      onRetry={retry}
    />
  );
}
