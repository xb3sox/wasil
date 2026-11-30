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
 * - WebKit: any error text containing "cancelled" (seen in CI: "Load
 *   request cancelled").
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

/** Browser events arrive out of order; allow this much around an event. */
const NAVIGATION_SLACK_MS = 2_000;

export interface RecordedError {
  readonly text: string;
  readonly at: number;
}

export interface RecordedRequest {
  readonly url: string;
  readonly frameId: string;
  readonly startedAt: number;
  /** "pending": neither `requestfinished` nor `requestfailed` arrived. */
  outcome: "pending" | "finished" | "failed";
  endedAt: number | null;
  errorText: string;
}

export interface RecordedNavigation {
  readonly frameId: string;
  readonly at: number;
  readonly url?: string;
}

const withoutScheme = (url: string) =>
  url.replace(/^[a-z][a-z0-9+.-]*:\/*/i, "");

/**
 * A document navigation of the request's frame started after the request
 * and before it ended (or, while it never ended, before `until`). Only
 * document requests count: `framenavigated` also fires for same-document
 * (history API) changes, which cancel nothing.
 */
const navigationDuring = (
  request: RecordedRequest,
  navigations: readonly RecordedNavigation[],
  until: number,
) =>
  navigations.some(
    (navigation) =>
      navigation.frameId === request.frameId &&
      navigation.at >= request.startedAt &&
      navigation.at <= (request.endedAt ?? until) + NAVIGATION_SLACK_MS,
  );

/**
 * The browser cancelled the request because its frame navigated: it failed
 * with a cancellation error text, or (WebKit drops some of these events)
 * it never finished, while a navigation of its frame was starting.
 */
export const wasAbortedByNavigation = (
  request: RecordedRequest,
  navigations: readonly RecordedNavigation[],
  errorAt: number,
) =>
  (request.outcome === "pending" ||
    (request.outcome === "failed" && isAbortFailure(request.errorText))) &&
  navigationDuring(request, navigations, errorAt);

/** A real failure: anything but a cancellation. */
const failedForReal = (request: RecordedRequest) =>
  request.outcome === "failed" && !isAbortFailure(request.errorText);

/** The requests whose URL a load-failure error names. */
const requestsNamedBy = (text: string, requests: readonly RecordedRequest[]) =>
  requests.filter((request) => {
    const target = withoutScheme(request.url);
    return (
      text.includes(`${target} due to`) ||
      text.includes(`${target}. `) ||
      text.endsWith(target)
    );
  });

const describe = (
  matches: readonly RecordedRequest[],
  navigations: readonly RecordedNavigation[],
  errorAt: number,
) =>
  matches.length === 0
    ? "no matching request"
    : matches
        .map(
          (request) =>
            `${request.outcome}${request.errorText ? `: ${request.errorText}` : ""}; navigation in flight: ${
              navigationDuring(request, navigations, errorAt) ? "yes" : "no"
            }; DIAG started ${errorAt - request.startedAt}ms before error, navs after start at ${navigations
              .filter(
                (n) =>
                  n.frameId === request.frameId && n.at >= request.startedAt,
              )
              .map((n) => `${n.at - errorAt}ms`)
              .join(",")}`,
        )
        .join(" | ");

/**
 * Splits recorded errors into those that fail the test and those that are a
 * side effect of the test's own navigation. A load-failure error is ignored
 * only when a request it names was cancelled by a navigation of that
 * request's frame and none of them failed for another reason; a CORS or
 * credential failure, or an error with no matching request, is reported
 * with the request context.
 */
export const classifyErrors = (
  errors: readonly RecordedError[],
  requests: readonly RecordedRequest[],
  navigations: readonly RecordedNavigation[],
) => {
  const reported: string[] = [];
  const ignored: string[] = [];

  for (const error of errors) {
    if (!LOAD_FAILURE.test(error.text)) {
      reported.push(error.text);
      continue;
    }
    const matches = requestsNamedBy(error.text, requests);
    const entry = `${error.text} [${describe(matches, navigations, error.at)}]`;
    const explained =
      matches.some((request) =>
        wasAbortedByNavigation(request, navigations, error.at),
      ) && !matches.some(failedForReal);
    (explained ? ignored : reported).push(entry);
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
 * loop shows up as a count. Requests and navigations are recorded so a
 * request the browser cancelled because the test navigated away is not
 * mistaken for an app fault.
 */
export const watchPageHealth = (page: Page): PageHealth => {
  const recorded: RecordedError[] = [];
  const requests: RecordedRequest[] = [];
  const navigations: RecordedNavigation[] = [];
  const byRequest = new WeakMap<Request, RecordedRequest>();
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
    const entry: RecordedRequest = {
      url: request.url(),
      frameId: requestFrameId(request),
      startedAt: now,
      outcome: "pending",
      endedAt: null,
      errorText: "",
    };
    byRequest.set(request, entry);
    requests.push(entry);
    if (request.isNavigationRequest()) {
      navigations.push({ frameId: entry.frameId, at: now, url: entry.url });
      if (request.frame() === page.mainFrame()) loads += 1;
    }
  });
  page.on("requestfinished", (request) => {
    const entry = byRequest.get(request);
    if (entry) {
      entry.outcome = "finished";
      entry.endedAt = Date.now();
    }
  });
  page.on("requestfailed", (request) => {
    const entry = byRequest.get(request);
    if (entry) {
      entry.outcome = "failed";
      entry.endedAt = Date.now();
      entry.errorText = request.failure()?.errorText ?? "";
    }
  });

  const classify = () => classifyErrors(recorded, requests, navigations);

  return {
    get errors() {
      // TEMPORARY diagnostic (issue 191): surface ignored entries with context.
      const { reported, ignored } = classify();
      const all = [
        ...reported,
        ...ignored.map((entry) => `DIAG-ignored: ${entry}`),
      ];
      if (all.length > 0) {
        const t0 = recorded[0]?.at ?? 0;
        all.push(
          `DIAG navigations: ${navigations.map((n) => `${n.frameId} ${n.url} @${n.at - t0}ms`).join(" ; ")} | errors @${recorded.map((e) => e.at - t0).join(",")}`,
        );
      }
      return all;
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
