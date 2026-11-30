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
 * WebKit's load-failure diagnostic, as the guard records it: "Fetch API
 * cannot load http://host/path due to access control checks." arrives as a
 * page error that Playwright splits at the first ":" (name "Fetch API cannot
 * load http", message "/host/path …"). WebKit uses the wording both for a
 * real CORS or credential failure and for a request it cancelled or refused
 * because the page navigated. Only WebKit's exact shape matches: an uncaught
 * Error with this text is recorded as "pageerror: Error: …" and never does.
 */
const WEBKIT_LOAD_FAILURE =
  /^pageerror: (?:Fetch API|XMLHttpRequest) cannot load https?:\s?\/{1,2}\S+ due to access control checks\.(?: \(at |$)/;

/** Browser events arrive out of order; allow this much around an event. */
const NAVIGATION_SLACK_MS = 2_000;

/** How long before a refused fetch's error its navigation may have started. */
const REFUSED_WINDOW_MS = 5_000;

export interface RecordedError {
  readonly text: string;
  readonly at: number;
}

export interface RecordedRequest {
  readonly url: string;
  readonly frameId: string;
  readonly startedAt: number;
  /**
   * "pending": nothing after the request was sent; "responded": response
   * headers arrived, body not yet finished.
   */
  outcome: "pending" | "responded" | "finished" | "failed";
  endedAt: number | null;
  errorText: string;
}

/** A document navigation of a frame: its request started, or it committed. */
export interface RecordedNavigation {
  readonly frameId: string;
  readonly at: number;
}

export interface NavigationLog {
  /** Document (navigation) requests, by frame. */
  readonly starts: readonly RecordedNavigation[];
  /** `framenavigated` events of the main frame (commits). */
  readonly mainFrameCommits: readonly number[];
  readonly mainFrameId: string;
}

const withoutScheme = (url: string) =>
  url.replace(/^[a-z][a-z0-9+.-]*:\/*/i, "");

/**
 * Cancellation evidence: the request failed with a cancellation error text
 * while a document navigation of its frame was starting (after the request
 * began, no later than shortly after it failed). Only document requests
 * count as navigations: `framenavigated` also fires for same-document
 * (history API) changes, which cancel nothing.
 */
export const wasAbortedByNavigation = (
  request: RecordedRequest,
  starts: readonly RecordedNavigation[],
) => {
  const { endedAt } = request;
  return (
    request.outcome === "failed" &&
    isAbortFailure(request.errorText) &&
    endedAt !== null &&
    starts.some(
      (start) =>
        start.frameId === request.frameId &&
        start.at >= request.startedAt &&
        start.at <= endedAt + NAVIGATION_SLACK_MS,
    )
  );
};

/**
 * The main frame was navigating away when the error was logged: a document
 * request started before the error (and after `notBefore`) and the new
 * document had not committed yet.
 */
const leavingDocumentAt = (
  errorAt: number,
  notBefore: number,
  navigation: NavigationLog,
) =>
  navigation.starts.some(
    (start) =>
      start.frameId === navigation.mainFrameId &&
      start.at <= errorAt &&
      start.at >= Math.max(notBefore, errorAt - REFUSED_WINDOW_MS) &&
      !navigation.mainFrameCommits.some(
        (commit) => commit > start.at && commit < errorAt,
      ),
  );

/** A real failure: anything but a cancellation. */
const failedForReal = (request: RecordedRequest) =>
  request.outcome === "failed" && !isAbortFailure(request.errorText);

/**
 * The requests a load-failure error can be about: same URL, started before
 * the error, and not completed well before it (a response just before the
 * error, as with a CORS block, keeps the request a candidate).
 */
const candidatesFor = (
  error: RecordedError,
  requests: readonly RecordedRequest[],
) =>
  requests.filter((request) => {
    const target = withoutScheme(request.url);
    const named =
      error.text.includes(`${target} due to`) ||
      error.text.includes(`${target}. `) ||
      error.text.endsWith(target);
    const completedBefore =
      request.outcome === "finished" &&
      request.endedAt !== null &&
      request.endedAt < error.at - NAVIGATION_SLACK_MS;
    return named && request.startedAt <= error.at && !completedBefore;
  });

const describe = (
  candidates: readonly RecordedRequest[],
  error: RecordedError,
  navigation: NavigationLog,
) => {
  const requests =
    candidates.length === 0
      ? "no request recorded"
      : candidates
          .map(
            (request) =>
              `${request.outcome}${request.errorText ? `: ${request.errorText}` : ""}; cancelled by navigation: ${
                wasAbortedByNavigation(request, navigation.starts)
                  ? "yes"
                  : "no"
              }`,
          )
          .join(" | ");
  const leaving = leavingDocumentAt(
    error.at,
    Math.max(0, ...candidates.map((request) => request.startedAt)),
    navigation,
  );
  return `${requests}; page navigating away: ${leaving ? "yes" : "no"}`;
};

/**
 * Splits recorded errors into those that fail the test and those that are a
 * side effect of the test's own navigation. Only WebKit's load-failure
 * diagnostic can be ignored, and only when no request it names failed for a
 * real reason and either
 * - one of them failed with a cancellation error while a navigation of its
 *   frame was starting, or
 * - none of them got a response (no request at all: WebKit refuses a fetch a
 *   document starts while it is being navigated away, with no network event;
 *   seen in Safari CI run 46340678551) and the main frame was navigating away
 *   when the error was logged.
 * A CORS or credential failure (another error text, or a response), or a
 * load failure with no navigation in flight, is reported with the context.
 */
export const classifyErrors = (
  errors: readonly RecordedError[],
  requests: readonly RecordedRequest[],
  navigation: NavigationLog,
  browserName: string,
) => {
  const reported: string[] = [];
  const ignored: string[] = [];

  for (const error of errors) {
    if (browserName !== "webkit" || !WEBKIT_LOAD_FAILURE.test(error.text)) {
      reported.push(error.text);
      continue;
    }
    const candidates = candidatesFor(error, requests);
    const entry = `${error.text} [${describe(candidates, error, navigation)}]`;
    const cancelled = candidates.some((request) =>
      wasAbortedByNavigation(request, navigation.starts),
    );
    const refused =
      candidates.every((request) => request.outcome === "pending") &&
      leavingDocumentAt(
        error.at,
        Math.max(0, ...candidates.map((request) => request.startedAt)),
        navigation,
      );
    const explained = !candidates.some(failedForReal) && (cancelled || refused);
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
  const starts: RecordedNavigation[] = [];
  const mainFrameCommits: number[] = [];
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
  const mainFrameId = frameId(page.mainFrame());
  const browserName = page.context().browser()?.browserType().name() ?? "";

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
      starts.push({ frameId: entry.frameId, at: now });
      if (request.frame() === page.mainFrame()) loads += 1;
    }
  });
  page.on("response", (response) => {
    const entry = byRequest.get(response.request());
    if (entry?.outcome === "pending") entry.outcome = "responded";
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
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) mainFrameCommits.push(Date.now());
  });

  const classify = () =>
    classifyErrors(
      recorded,
      requests,
      { starts, mainFrameCommits, mainFrameId },
      browserName,
    );

  return {
    get errors() {
      return classify().reported;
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
