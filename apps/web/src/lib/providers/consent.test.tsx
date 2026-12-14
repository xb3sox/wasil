import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { ConsentProvider } from "./consent";

vi.mock("@c15t/nextjs", () => ({
  ConsentRoot: ({ children }: { children: React.ReactNode }) => children,
  ConsentBanner: () => null,
  ConsentDialog: () => null,
}));

// The banner shows only while no consent choice is stored; none here.
vi.mock("@c15t/nextjs/headless", () => ({
  useHeadlessConsentUI: () => ({ banner: { isVisible: false } }),
}));

vi.mock("@c15t/nextjs/server", () => ({
  resolveConsent: () => Promise.resolve(undefined),
}));

it("renders the page content exactly once", async () => {
  const text = "Page content";
  const page = <main>{text}</main>;
  const tree = await ConsentProvider({ children: page, locale: "en" });

  expect(renderToStaticMarkup(tree)).toBe("<main>Page content</main>");
});
