"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { ErrorRetry } from "@workspace/ui-web/error-retry";

/**
 * Inline state for a server render the API rate limited (429): counts down
 * the `Retry-After` seconds and re-renders the route in place on retry,
 * instead of throwing to the full error page.
 */
export function RateLimited({
  retryAfterSeconds,
}: {
  retryAfterSeconds: number;
}) {
  const { t } = useTranslation("common");
  const router = useRouter();
  const [seconds, setSeconds] = useState(retryAfterSeconds);

  useEffect(() => {
    if (seconds <= 0) {
      return;
    }
    const timer = setTimeout(() => setSeconds((left) => left - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  return (
    <ErrorRetry
      title={t("error.rateLimited.title")}
      description={
        seconds > 0
          ? t("error.rateLimited.retryIn", { seconds })
          : t("error.rateLimited.ready")
      }
      retryLabel={t("tryAgain")}
      onRetry={() => router.refresh()}
    />
  );
}
