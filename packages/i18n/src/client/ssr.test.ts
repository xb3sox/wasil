import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { useTranslation } from "react-i18next";
import { describe, expect, it } from "vitest";

import { I18nProvider } from ".";

const Label = () => createElement("b", null, useTranslation().t("k" as never));

const render = (locale: string, text: string) =>
  renderToString(
    createElement(
      I18nProvider as never,
      {
        locale,
        defaultLocale: "ar",
        resources: { [locale]: { common: { k: text } } },
      },
      createElement(Label),
    ),
  );

describe("I18nProvider SSR", () => {
  it("does not leak the first rendered locale into later renders", () => {
    expect(render("ar", "مرحبا")).toContain("مرحبا");
    const en = render("en", "Hello");
    expect(en).toContain("Hello");
    expect(en).not.toContain("مرحبا");
  });
});
