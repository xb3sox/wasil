// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import ErrorPage from "./error";

vi.mock("@workspace/i18n", () => ({
  useTranslation: () => ({ t: (key: string) => `t:${key}` }),
}));
vi.mock("@workspace/monitoring-web", () => ({
  captureException: vi.fn<() => void>(),
}));
vi.mock("~/modules/common/turbo-link", () => ({
  TurboLink: ({ children }: { children: React.ReactNode }) => (
    <span>{children}</span>
  ),
}));

const render = (error: Error & { digest?: string }) =>
  renderToStaticMarkup(<ErrorPage error={error} retry={() => undefined} />);

describe("locale error boundary", () => {
  it("never shows the raw error message", () => {
    const html = render(
      Object.assign(
        new Error("Minified React error #441; visit https://react.dev"),
        { digest: "4287786284" },
      ),
    );
    expect(html).not.toContain("Minified React error");
    expect(html).not.toContain("react.dev");
    expect(html).toContain("t:error.apologies");
  });

  it("shows the digest as a reference code", () => {
    const html = render(
      Object.assign(new Error("x"), { digest: "4287786284" }),
    );
    expect(html).toContain("t:error.reference");
    expect(html).toContain("4287786284");
  });

  it("hides the reference when there is no digest", () => {
    const html = render(new Error("boom"));
    expect(html).not.toContain("t:error.reference");
    expect(html).not.toContain("boom");
  });
});
