/* eslint-disable i18next/no-literal-string */
"use client";

import { useEffect } from "react";

import { captureException } from "@workspace/monitoring-web";

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    captureException(error);
  }, [error]);

  // Outside every provider, so no i18n: Arabic first, English second. Never
  // render error.message or error.stack: they can leak internals.
  return (
    <html lang="ar" dir="rtl">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          fontFamily: "system-ui, sans-serif",
          textAlign: "center",
          padding: 24,
        }}
      >
        <main style={{ display: "grid", gap: 12, maxWidth: 420 }}>
          <h1 style={{ margin: 0, fontSize: 28 }}>حدث خطأ ما</h1>
          <p lang="en" dir="ltr" style={{ margin: 0, opacity: 0.7 }}>
            Something went wrong
          </p>
          {error.digest && (
            <p style={{ margin: 0, fontSize: 14, opacity: 0.7 }}>
              رمز المرجع · Reference: <code dir="ltr">{error.digest}</code>
            </p>
          )}
          <button
            type="button"
            onClick={() => retry()}
            style={{
              minHeight: 44,
              padding: "0 20px",
              fontSize: 16,
              cursor: "pointer",
            }}
          >
            حاول مرة أخرى · Try again
          </button>
        </main>
      </body>
    </html>
  );
}
