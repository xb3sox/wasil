import { expect, test } from "@playwright/test";

import {
  classifyErrors,
  isAbortFailure,
  type RecordedRequest,
} from "../helpers/page-health";

// Pure checks of the page-health guard's classification; no browser.

const ORIGIN = "http://localhost:3000";
const LIST = `${ORIGIN}/api/auth/organization/list`;
const MEMBERS = `${ORIGIN}/api/auth/organization/list-members?organizationId=o1&filterField=userId&filterValue=u1&filterOperator=eq`;

// Verbatim shape from Safari CI (runs 46329980457, 46337754075): WebKit logs
// "Fetch API cannot load http://… due to access control checks." and
// Playwright splits it into name "Fetch API cannot load http" and message
// "/localhost:3000/…".
const webkitLoadError = (url: string, at = 1_500) => ({
  text: `pageerror: Fetch API cannot load http: /${url.slice("http://".length)} due to access control checks. (at ${ORIGIN}/en/dashboard/e2e-org)`,
  at,
});

const request = (
  url: string,
  outcome: RecordedRequest["outcome"],
  errorText = "",
  overrides: Partial<RecordedRequest> = {},
): RecordedRequest => ({
  url,
  frameId: "frame-1",
  startedAt: 1_000,
  outcome,
  endedAt: outcome === "pending" ? null : 1_400,
  errorText,
  ...overrides,
});

const navigationAt = (at: number, frameId = "frame-1") => ({ frameId, at });

test.describe("page-health classification", () => {
  test("abort error texts: Chromium, Firefox, WebKit", () => {
    // What Playwright 1.61's network managers treat as a cancelled request.
    expect(isAbortFailure("net::ERR_ABORTED")).toBe(true);
    expect(isAbortFailure("NS_BINDING_ABORTED")).toBe(true);
    // WebKit text seen in Safari CI run 46337754075.
    expect(isAbortFailure("Load request cancelled")).toBe(true);
    // Real failures.
    expect(isAbortFailure("net::ERR_FAILED")).toBe(false);
    expect(isAbortFailure("net::ERR_CONNECTION_REFUSED")).toBe(false);
    expect(isAbortFailure("NS_ERROR_CONNECTION_REFUSED")).toBe(false);
    expect(isAbortFailure("")).toBe(false);
  });

  test("ignores a WebKit load error for a fetch cancelled by the test's navigation", () => {
    const { reported, ignored } = classifyErrors(
      [webkitLoadError(LIST)],
      [request(LIST, "failed", "Load request cancelled")],
      [navigationAt(1_200)],
    );
    expect(reported).toEqual([]);
    expect(ignored).toHaveLength(1);
    expect(ignored[0]).toContain("navigation in flight: yes");
  });

  test("ignores it when WebKit sent no requestfailed for the cancelled fetch", () => {
    const { reported } = classifyErrors(
      [webkitLoadError(MEMBERS)],
      [request(MEMBERS, "pending")],
      [navigationAt(1_300)],
    );
    expect(reported).toEqual([]);
  });

  test("tolerates the navigation event arriving just after the failure", () => {
    const { reported } = classifyErrors(
      [webkitLoadError(MEMBERS)],
      [request(MEMBERS, "failed", "Load request cancelled")],
      [navigationAt(1_900)],
    );
    expect(reported).toEqual([]);
  });

  test("reports a real CORS or credential failure with the same wording", () => {
    // WebKit's CORS error text below is an unverified example; any text
    // that is not a cancellation must be reported, navigation or not.
    const { reported, ignored } = classifyErrors(
      [webkitLoadError(LIST)],
      [
        request(
          LIST,
          "failed",
          `Origin ${ORIGIN} is not allowed by Access-Control-Allow-Origin. Status code: 200`,
        ),
        request(LIST, "pending", "", { startedAt: 1_100 }),
      ],
      [navigationAt(1_200)],
    );
    expect(ignored).toEqual([]);
    expect(reported).toHaveLength(1);
    expect(reported[0]).toContain("failed: Origin");
  });

  test("reports a cancelled or unfinished request when no navigation of its frame was in flight", () => {
    for (const outcome of ["failed", "pending"] as const) {
      const entry = request(
        LIST,
        outcome,
        outcome === "failed" ? "Load request cancelled" : "",
      );
      // Navigation before the request started.
      expect(
        classifyErrors([webkitLoadError(LIST)], [entry], [navigationAt(500)])
          .reported,
      ).toHaveLength(1);
      // Another frame navigated.
      expect(
        classifyErrors(
          [webkitLoadError(LIST)],
          [entry],
          [navigationAt(1_200, "frame-2")],
        ).reported,
      ).toHaveLength(1);
      // Navigation long after the request ended / the error.
      expect(
        classifyErrors([webkitLoadError(LIST)], [entry], [navigationAt(10_000)])
          .reported,
      ).toHaveLength(1);
    }
  });

  test("does not excuse a request that got a response around the error", () => {
    for (const endedAt of [1_400, 1_600]) {
      const { reported } = classifyErrors(
        [webkitLoadError(LIST)],
        [request(LIST, "finished", "", { endedAt })],
        [navigationAt(1_200)],
      );
      expect(reported).toHaveLength(1);
    }
  });

  test("ignores a fetch WebKit refused while the page was navigating away", () => {
    // Safari CI run 46340678551: no request for the URL reached the network;
    // the main frame started navigating 535 ms before the error. Earlier
    // completed requests and later ones for the same URL do not count.
    const { reported, ignored } = classifyErrors(
      [webkitLoadError(MEMBERS, 10_000)],
      [
        request(MEMBERS, "finished", "", { startedAt: 1_000, endedAt: 1_200 }),
        request(MEMBERS, "failed", "net::ERR_FAILED", { startedAt: 10_700 }),
      ],
      [navigationAt(9_465)],
    );
    expect(reported).toEqual([]);
    expect(ignored[0]).toContain(
      "no request recorded; main-frame navigation just before: yes",
    );
  });

  test("reports a load error with no request and no navigation around it", () => {
    for (const navigations of [
      [],
      [navigationAt(1_200, "frame-2")],
      [navigationAt(10_000)],
    ]) {
      const { reported } = classifyErrors(
        [webkitLoadError(LIST)],
        // A cancelled list-members request does not explain a failed list
        // request.
        [request(MEMBERS, "failed", "Load request cancelled")],
        navigations,
      );
      expect(reported).toHaveLength(1);
      expect(reported[0]).toContain("no request recorded");
    }
  });

  test("never ignores React or uncaught errors", () => {
    const hydration = {
      text: `pageerror: Error: Minified React error #418; visit https://react.dev/errors/418 (at ${ORIGIN}/en/dashboard/x/agents/new)`,
      at: 1_500,
    };
    const { reported } = classifyErrors(
      [hydration],
      [request(LIST, "failed", "Load request cancelled")],
      [navigationAt(1_200)],
    );
    expect(reported).toEqual([hydration.text]);
  });
});
