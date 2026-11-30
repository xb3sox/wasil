import { expect, test } from "@playwright/test";

import {
  classifyErrors,
  isAbortFailure,
  type RecordedFailure,
} from "../helpers/page-health";

// Pure checks of the page-health guard's classification; no browser.

const ORIGIN = "http://localhost:3000";
const LIST = `${ORIGIN}/api/auth/organization/list`;
const MEMBERS = `${ORIGIN}/api/auth/organization/list-members?organizationId=o1&filterField=userId&filterValue=u1&filterOperator=eq`;

// Verbatim shape from Safari CI run 46329980457: WebKit logs "Fetch API
// cannot load http://… due to access control checks." and Playwright splits
// it into name "Fetch API cannot load http" and message "/localhost:3000/…".
const webkitLoadError = (url: string) => ({
  text: `pageerror: Fetch API cannot load http: /${url.slice("http://".length)} due to access control checks. (at ${ORIGIN}/en/dashboard/e2e-org)`,
  at: 1_500,
});

const failure = (
  url: string,
  errorText: string,
  overrides: Partial<RecordedFailure> = {},
): RecordedFailure => ({
  url,
  frameId: "frame-1",
  errorText,
  startedAt: 1_000,
  failedAt: 1_400,
  ...overrides,
});

const navigationAt = (at: number, frameId = "frame-1") => ({ frameId, at });

test.describe("page-health classification", () => {
  test("abort error texts: Chromium, Firefox, WebKit", () => {
    // Confirmed in Playwright 1.61's network managers (what they treat as
    // a cancelled request).
    expect(isAbortFailure("net::ERR_ABORTED")).toBe(true);
    expect(isAbortFailure("NS_BINDING_ABORTED")).toBe(true);
    // WebKit: Playwright treats any error text containing "cancelled" as
    // cancelled; the exact sentence below is unverified.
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
      [failure(LIST, "cancelled")],
      [navigationAt(1_200)],
    );
    expect(reported).toEqual([]);
    expect(ignored).toHaveLength(1);
    expect(ignored[0]).toContain("navigation in flight: yes");
  });

  test("tolerates the navigation event arriving just after the failure", () => {
    const { reported } = classifyErrors(
      [webkitLoadError(MEMBERS)],
      [failure(MEMBERS, "cancelled")],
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
        failure(
          LIST,
          `Origin ${ORIGIN} is not allowed by Access-Control-Allow-Origin. Status code: 200`,
        ),
      ],
      [navigationAt(1_200)],
    );
    expect(ignored).toEqual([]);
    expect(reported).toHaveLength(1);
    expect(reported[0]).toContain("request failed: Origin");
  });

  test("reports a cancelled request when no navigation of its frame was in flight", () => {
    const before = classifyErrors(
      [webkitLoadError(LIST)],
      [failure(LIST, "cancelled")],
      [navigationAt(500)],
    );
    expect(before.reported[0]).toContain("navigation in flight: no");

    const otherFrame = classifyErrors(
      [webkitLoadError(LIST)],
      [failure(LIST, "cancelled")],
      [navigationAt(1_200, "frame-2")],
    );
    expect(otherFrame.reported).toHaveLength(1);

    const muchLater = classifyErrors(
      [webkitLoadError(LIST)],
      [failure(LIST, "cancelled")],
      [navigationAt(10_000)],
    );
    expect(muchLater.reported).toHaveLength(1);
  });

  test("reports a load error with no matching failed request", () => {
    const { reported } = classifyErrors(
      [webkitLoadError(LIST)],
      [failure(MEMBERS, "cancelled")],
      [navigationAt(1_200)],
    );
    // A cancelled list-members request does not explain a failed list request.
    expect(reported).toHaveLength(1);
    expect(reported[0]).toContain("no matching failed request");
  });

  test("never ignores React or uncaught errors", () => {
    const hydration = {
      text: `pageerror: Error: Minified React error #418; visit https://react.dev/errors/418 (at ${ORIGIN}/en/dashboard/x/agents/new)`,
      at: 1_500,
    };
    const { reported } = classifyErrors(
      [hydration],
      [failure(LIST, "cancelled")],
      [navigationAt(1_200)],
    );
    expect(reported).toEqual([hydration.text]);
  });
});
