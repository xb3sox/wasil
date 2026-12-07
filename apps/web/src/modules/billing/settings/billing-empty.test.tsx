// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { BillingEmpty } from "./billing-empty";

vi.mock("@workspace/i18n", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, number>) =>
      values ? `${key} ${values.count}` : key,
  }),
}));

const render = () => {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(<BillingEmpty />);
  return host;
};

describe("BillingEmpty", () => {
  it("follows the Empty pattern", () => {
    const host = render();
    expect(host.querySelector('[data-slot="empty-state"]')).not.toBeNull();
    expect(host.querySelector("h2")?.textContent).toBe(
      "settings.notEnabled.title",
    );
  });

  it("lists the free limits and shows no prices", () => {
    const host = render();
    expect(host.querySelectorAll("li")).toHaveLength(4);
    expect(host.textContent).not.toMatch(/SAR|ر\.س|﷼/);
  });
});
