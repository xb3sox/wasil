import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { strategy as googleAnalytics } from "../../../../../packages/analytics/web/src/providers/google-analytics";
import { strategy as plausible } from "../../../../../packages/analytics/web/src/providers/plausible";
import { strategy as umami } from "../../../../../packages/analytics/web/src/providers/umami";

// The providers are swapped in by editing packages/analytics/web; their env
// modules require the provider's variables, so they are stubbed here.
vi.mock(
  "../../../../../packages/analytics/web/src/providers/google-analytics/env",
  () => ({
    env: { NEXT_PUBLIC_GOOGLE_ANALYTICS_MEASUREMENT_ID: "G-TEST" },
  }),
);
vi.mock(
  "../../../../../packages/analytics/web/src/providers/plausible/env",
  () => ({
    env: {
      NEXT_PUBLIC_PLAUSIBLE_DOMAIN: "example.com",
      NEXT_PUBLIC_PLAUSIBLE_HOST: "https://plausible.example.com",
    },
  }),
);
vi.mock(
  "../../../../../packages/analytics/web/src/providers/umami/env",
  () => ({
    env: {
      NEXT_PUBLIC_UMAMI_HOST: "https://umami.example.com",
      NEXT_PUBLIC_UMAMI_WEBSITE_ID: "site",
    },
  }),
);

describe.each([
  ["google-analytics", googleAnalytics],
  ["plausible", plausible],
  ["umami", umami],
] as const)("%s provider", (_name, { Provider }) => {
  it("stamps the CSP nonce on its script tag", () => {
    const html = renderToStaticMarkup(
      <Provider enabled nonce="test-nonce">
        <hr />
      </Provider>,
    );

    expect(html).toMatch(/<script[^>]* nonce="test-nonce"/);
    expect(html).toContain("<hr/>");
  });

  it("renders no script without consent", () => {
    const html = renderToStaticMarkup(
      <Provider enabled={false} nonce="test-nonce">
        <hr />
      </Provider>,
    );

    expect(html).not.toContain("<script");
  });
});
