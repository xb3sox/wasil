import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

import { LazyConsentBanner } from "./consent-banner";

const state = vi.hoisted(() => ({ isVisible: true }));

vi.mock("@c15t/nextjs/headless", () => ({
  useHeadlessConsentUI: () => ({ banner: { isVisible: state.isVisible } }),
}));

// next/dynamic resolves to the stub synchronously, like a loaded chunk.
vi.mock("next/dynamic", () => ({
  default: () => () => <div data-testid="consent-banner" />,
}));

beforeEach(() => {
  state.isVisible = true;
});

it("renders the banner while no consent choice is stored", () => {
  expect(renderToStaticMarkup(<LazyConsentBanner />)).toContain(
    "consent-banner",
  );
});

it("renders nothing (and loads no banner code) once a choice is stored", () => {
  state.isVisible = false;
  expect(renderToStaticMarkup(<LazyConsentBanner />)).toBe("");
});
