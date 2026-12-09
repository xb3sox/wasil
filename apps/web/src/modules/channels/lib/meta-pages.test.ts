import { describe, expect, it } from "vitest";

import {
  metaConnectOutcomeOf,
  metaPageLinks,
  withoutMetaOutcome,
} from "./meta-pages";
import { channelsErrorKey } from "./state";

describe("meta pages helpers", () => {
  it("reads the OAuth outcome the callback put in the URL", () => {
    expect(
      metaConnectOutcomeOf(
        new URLSearchParams("meta=connected&connected=2&taken=1&failed=0"),
      ),
    ).toEqual({ status: "connected", connected: 2, taken: 1, failed: 0 });
    expect(metaConnectOutcomeOf(new URLSearchParams("meta=denied"))).toEqual({
      status: "denied",
      connected: 0,
      taken: 0,
      failed: 0,
    });
    expect(
      metaConnectOutcomeOf(new URLSearchParams("meta=pwned&connected=-4")),
    ).toBeNull();
    expect(metaConnectOutcomeOf(new URLSearchParams("connect=1"))).toBeNull();
    expect(
      metaConnectOutcomeOf(new URLSearchParams("meta=none&taken=1e9")),
    ).toEqual({ status: "none", connected: 0, taken: 0, failed: 0 });
  });

  it("drops only the outcome params from the query", () => {
    expect(
      withoutMetaOutcome(
        "connect=abc&meta=connected&connected=1&taken=0&failed=0",
      ),
    ).toBe("connect=abc");
  });

  it("links real Pages to Facebook and Instagram, never test Pages", () => {
    expect(
      metaPageLinks({
        pageId: "104830228123456",
        instagramUsername: "wasil.cafe",
        sandbox: false,
      }),
    ).toEqual({
      facebook: "https://www.facebook.com/104830228123456",
      instagram: "https://www.instagram.com/wasil.cafe/",
    });
    expect(
      metaPageLinks({ pageId: "9", instagramUsername: "x", sandbox: true }),
    ).toEqual({ facebook: null, instagram: null });
  });

  it("maps the Meta API errors to channel error keys", () => {
    expect(channelsErrorKey({ status: 503, code: "meta.not_configured" })).toBe(
      "metaNotConfigured",
    );
    expect(channelsErrorKey({ status: 400, code: "meta.invalid_state" })).toBe(
      "metaInvalidState",
    );
  });
});
