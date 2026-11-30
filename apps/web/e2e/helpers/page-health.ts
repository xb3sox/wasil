import type { Frame, Page, Request } from "@playwright/test";

/**
 * Console errors that mean React or the app broke. Blocked third-party
 * requests (analytics behind the CSP, failed asset loads) are not app faults.
 */
const APP_FAULT =
  /hydrat|did(?: not|n't) match|Minified React error|Switched to client rendering|Uncaught/i;

/**
 * `request.failure().errorText` when the browser itself cancelled the
 * request (navigation away, page close). These are the values Playwright's
 * own network managers treat as "canceled":
 * - Chromium: `net::ERR_ABORTED`.
 * - Firefox: `NS_BINDING_ABORTED`.
 * - WebKit: any error text containing "cancelled".
 */
export const isAbortFailure = (errorText: string) =>
  errorText === "net::ERR_ABORTED" ||
  errorText === "NS_BINDING_ABORTED" ||
  errorText.toLowerCase().includes("cancelled");

/**
 * WebKit reports a failed fetch/XHR as a page error that names the URL:
 * "Fetch API cannot load http://host/path due to access control checks."
 * (Playwright splits it at the first ":", so the message part starts at
 * "/host/path"). WebKit uses that wording both for a real CORS or credential
 * failure and for a request it cancelled because the page navigated.
 */
const LOAD_FAILURE =
  /(?:Fetch API|XMLHttpRequest) cannot load|due to access control checks/i;

/** Browser events arrive out of order; allow this much after a failure. */
const NAVIGATION_SLACK_MS = 2_000;

export interface RecordedError {
  readonly text: string;
  readonly at: number;
}

export interface RecordedFailure {
  readonly url: string;
  readonly frameId: string;
  readonly errorText: string;
  readonly startedAt: number;
  readonly failedAt: number;
}

export interface RecordedNavigation {
  readonly frameId: string;
  readonly at: number;
}

const withoutScheme = (url: string) =>
  url.replace(/^[a-z][a-z0-9+.-]*:\/*/i, "");

/**
 * A document navigation of the request's frame started while it was in
 * flight. Only document requests count: `framenavigated` also fires for
 * same-document (history API) changes, which cancel nothing.
 */
const navigationInFlight = (
  failure: RecordedFailure,
  navigations: readonly RecordedNavigation[],
) =>
  navigations.some(
    (navigation) =>
      navigation.frameId === failure.frameId &&
      navigation.at >= failure.startedAt &&
      navigation.at <= failure.failedAt + NAVIGATION_SLACK_MS,
  );

/** The request was cancelled by the browser because its frame navigated. */
export const wasAbortedByNavigation = (
  failure: RecordedFailure,
  navigations: readonly RecordedNavigation[],
) =>
  isAbortFailure(failure.errorText) && navigationInFlight(failure, navigations);

/** The failed requests whose URL a load-failure error names. */
const failuresNamedBy = (text: string, failures: readonly RecordedFailure[]) =>
  failures.filter((failure) => {
    const target = withoutScheme(failure.url);
    return (
      text.includes(`${target} due to`) ||
      text.includes(`${target}. `) ||
      text.endsWith(target)
    );
  });

const describe = (
  failures: readonly RecordedFailure[],
  navigations: readonly RecordedNavigation[],
) =>
  failures.length === 0
    ? "no matching failed request"
    : failures
        .map(
          (failure) =>
            `request failed: ${failure.errorText || "(no error text)"}; navigation in flight: ${
              navigationInFlight(failure, navigations) ? "yes" : "no"
            }`,
        )
        .join(" | ");

/**
 * Splits recorded errors into those that fail the test and those that are a
 * side effect of the test's own navigation. A load-failure error is ignored
 * only when every request it names was cancelled by a navigation of that
 * request's frame; a CORS or credential failure, or an error with no
 * matching request, is reported with the request context.
 */
export const classifyErrors = (
  errors: readonly RecordedError[],
  failures: readonly RecordedFailure[],
  navigations: readonly RecordedNavigation[],
) => {
  const reported: string[] = [];
  const ignored: string[] = [];

  for (const error of errors) {
    if (!LOAD_FAILURE.test(error.text)) {
      reported.push(error.text);
      continue;
    }
    const matches = failuresNamedBy(error.text, failures);
    const entry = `${error.text} [${describe(matches, navigations)}]`;
    if (
      matches.length > 0 &&
      matches.every((failure) => wasAbortedByNavigation(failure, navigations))
    ) {
      ignored.push(entry);
    } else {
      reported.push(entry);
    }
  }

  return { reported, ignored };
};

export interface PageHealth {
  /** Page errors and React/app console errors that fail the test, in order. */
  readonly errors: string[];
  /** Load failures explained by the test's own navigation, with context. */
  readonly ignored: string[];
  /** Full document loads of the main frame since the last reset. */
  documentLoads: () => number;
  resetDocumentLoads: () => void;
}

/**
 * Collects page errors and React/app console errors (hydration mismatches
 * are logged as errors in development and thrown as page errors in
 * production) and counts full document loads of the main frame, so a reload
 * loop shows up as a count. Failed requests and navigations are recorded so
 * a request the browser cancelled because the test navigated away is not
 * mistaken for an app fault.
 */
export const watchPageHealth = (page: Page): PageHealth => {
  const recorded: RecordedError[] = [];
  const failures: RecordedFailure[] = [];
  const navigations: RecordedNavigation[] = [];
  const started = new WeakMap<Request, number>();
  const frameIds = new WeakMap<Frame, string>();
  let frameCount = 0;
  let loads = 0;

  const frameId = (frame: Frame) => {
    let id = frameIds.get(frame);
    if (!id) {
      frameCount += 1;
      id = `frame-${frameCount}`;
      frameIds.set(frame, id);
    }
    return id;
  };
  const requestFrameId = (request: Request) => {
    try {
      return frameId(request.frame());
    } catch {
      // Service-worker requests have no frame.
      return "no-frame";
    }
  };

  page.on("pageerror", (error) => {
    const text = error.name ? `${error.name}: ${error.message}` : error.message;
    recorded.push({
      text: `pageerror: ${text} (at ${page.url()})`,
      at: Date.now(),
    });
  });
  page.on("console", (message) => {
    if (message.type() === "error" && APP_FAULT.test(message.text())) {
      recorded.push({ text: `console: ${message.text()}`, at: Date.now() });
    }
  });
  page.on("request", (request) => {
    const now = Date.now();
    started.set(request, now);
    if (request.isNavigationRequest()) {
      navigations.push({ frameId: requestFrameId(request), at: now });
      if (request.frame() === page.mainFrame()) loads += 1;
    }
  });
  page.on("requestfailed", (request) => {
    const now = Date.now();
    failures.push({
      url: request.url(),
      frameId: requestFrameId(request),
      errorText: request.failure()?.errorText ?? "",
      startedAt: started.get(request) ?? now,
      failedAt: now,
    });
  });

  const classify = () => classifyErrors(recorded, failures, navigations);

  return {
    get errors() {
      // TEMPORARY diagnostic (issue 191): surface ignored entries with context.
      const { reported, ignored } = classify();
      return [...reported, ...ignored.map((entry) => `DIAG-ignored: ${entry}`)];
    },
    get ignored() {
      return classify().ignored;
    },
    documentLoads: () => loads,
    resetDocumentLoads: () => {
      loads = 0;
    },
  };
};
