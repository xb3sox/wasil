// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SupportWidgetPresence } from "./support-widget-presence";

const mocks = vi.hoisted(() => ({
  env: {} as { SUPPORT_WIDGET_AGENT_ID?: string },
  locale: "ar",
}));

vi.mock("../../../../env.config", () => ({ default: mocks.env }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers({ "x-nonce": "test-nonce" })),
}));
vi.mock("~/lib/i18n", () => ({
  getLocale: () => Promise.resolve(mocks.locale),
}));

const ROOT_ID = "wasil-widget-root";

const launcher = () => {
  const element = document.createElement("div");
  element.id = ROOT_ID;
  return element;
};

const flushObservers = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

const render = async () => {
  const { SupportWidget } = await import("./support-widget");
  const element = await SupportWidget();
  return element ? renderToStaticMarkup(element) : null;
};

describe("SupportWidget", () => {
  beforeEach(() => {
    vi.resetModules();
    delete mocks.env.SUPPORT_WIDGET_AGENT_ID;
    mocks.locale = "ar";
  });

  it("renders no script when SUPPORT_WIDGET_AGENT_ID is unset", async () => {
    expect(await render()).toBeNull();
  });

  it("renders no script when SUPPORT_WIDGET_AGENT_ID is blank", async () => {
    mocks.env.SUPPORT_WIDGET_AGENT_ID = "   ";

    expect(await render()).toBeNull();
  });

  it.each(["ar", "en"])(
    "loads widget.js for the agent in the page language (%s), with the CSP nonce",
    async (locale) => {
      mocks.env.SUPPORT_WIDGET_AGENT_ID = " agent_support ";
      mocks.locale = locale;

      const html = await render();

      expect(html).toMatch(/^<script [^>]*><\/script>$/);
      expect(html).toContain('src="/widget.js"');
      expect(html).toContain('data-agent-id="agent_support"');
      expect(html).toContain(`data-lang="${locale}"`);
      expect(html).toContain('nonce="test-nonce"');
      expect(html).toContain("async");
    },
  );
});

// One module instance (its state is per document), so every test ends with
// the page shown and no launcher left to park for the next one.
describe("SupportWidgetPresence", () => {
  beforeEach(() => {
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const setup = () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    return {
      show: (page = "contact") =>
        act(async () => {
          root.render(<SupportWidgetPresence key={page} />);
        }),
      leave: () =>
        act(async () => {
          root.render(null);
        }),
      unmount: () =>
        act(async () => {
          document.getElementById(ROOT_ID)?.remove();
          root.unmount();
        }),
    };
  };

  it("hides the launcher on pages without it and brings the same one back", async () => {
    const page = setup();
    await page.show();
    const widget = launcher();
    document.body.append(widget);

    await page.leave();
    expect(document.getElementById(ROOT_ID)).toBeNull();

    await page.show();
    expect(document.getElementById(ROOT_ID)).toBe(widget);
    await page.unmount();
  });

  it("hides a launcher that mounts after the visitor left the page", async () => {
    const page = setup();
    await page.show();
    await page.leave();

    const widget = launcher();
    document.body.append(widget);
    await flushObservers();
    expect(document.getElementById(ROOT_ID)).toBeNull();

    await page.show();
    expect(document.getElementById(ROOT_ID)).toBe(widget);
    await page.unmount();
  });

  it("keeps the launcher in place between pages that show it", async () => {
    const page = setup();
    await page.show("docs");
    const widget = launcher();
    document.body.append(widget);
    const remove = vi.spyOn(widget, "remove");

    // The next page mounts in the same commit the previous one unmounts.
    await page.show("contact");
    await flushObservers();

    expect(remove).not.toHaveBeenCalled();
    expect(document.getElementById(ROOT_ID)).toBe(widget);
    await page.unmount();
  });
});
