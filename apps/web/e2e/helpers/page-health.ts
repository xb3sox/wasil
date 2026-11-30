import type { Page } from "@playwright/test";

/**
 * Console errors that mean React or the app broke. Blocked third-party
 * requests (analytics behind the CSP, failed asset loads) are not app faults.
 */
const APP_FAULT =
  /hydrat|did(?: not|n't) match|Minified React error|Switched to client rendering|Uncaught/i;

export interface PageHealth {
  /** Uncaught page errors and console errors, in order. */
  readonly errors: string[];
  /** Full document loads of the main frame since the last reset. */
  documentLoads: () => number;
  resetDocumentLoads: () => void;
}

/**
 * Collects page errors and React/app console errors (hydration mismatches
 * are logged as errors in development and thrown as page errors in
 * production) and counts full document loads of the main frame, so a reload
 * loop shows up as a count.
 */
export const watchPageHealth = (page: Page): PageHealth => {
  const errors: string[] = [];
  let loads = 0;

  page.on("pageerror", (error) => {
    errors.push(`pageerror: ${error.message} (at ${page.url()})`);
  });
  page.on("console", (message) => {
    if (message.type() === "error" && APP_FAULT.test(message.text())) {
      errors.push(`console: ${message.text()}`);
    }
  });
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      loads += 1;
    }
  });

  return {
    errors,
    documentLoads: () => loads,
    resetDocumentLoads: () => {
      loads = 0;
    },
  };
};
