import { describe, expect, it } from "vitest";

import {
  buildBrandingPatch,
  DEFAULT_WIDGET_COLOR,
  isHexColor,
  toAppearanceDraft,
} from "./appearance";

describe("widget appearance", () => {
  it("fills defaults the widget would use when nothing is saved", () => {
    expect(toAppearanceDraft(undefined)).toEqual({
      primaryColor: DEFAULT_WIDGET_COLOR,
      position: "bottom-right",
      avatarUrl: "",
    });
    expect(
      toAppearanceDraft({
        primaryColor: "#112233",
        position: "bottom-left",
        avatarUrl: "https://cdn.example.com/logo.png",
      }),
    ).toEqual({
      primaryColor: "#112233",
      position: "bottom-left",
      avatarUrl: "https://cdn.example.com/logo.png",
    });
  });

  it("validates hex colours like the API", () => {
    expect(isHexColor("#a1B2c3")).toBe(true);
    for (const bad of ["", "#abc", "a1b2c3", "#a1b2c3d4", "#gggggg"]) {
      expect(isHexColor(bad)).toBe(false);
    }
  });

  it("sends only the fields that changed", () => {
    const saved = toAppearanceDraft({ primaryColor: "#112233" });
    expect(buildBrandingPatch(saved, saved)).toEqual({ ok: true, patch: {} });
    expect(
      buildBrandingPatch(saved, {
        ...saved,
        primaryColor: "#AABBCC",
        position: "bottom-left",
      }),
    ).toEqual({
      ok: true,
      patch: { primaryColor: "#aabbcc", position: "bottom-left" },
    });
  });

  it("trims the logo url and clears it with null", () => {
    const saved = toAppearanceDraft({
      avatarUrl: "https://cdn.example.com/a.png",
    });
    expect(
      buildBrandingPatch(saved, {
        ...saved,
        avatarUrl: " https://cdn.example.com/b.png ",
      }),
    ).toEqual({
      ok: true,
      patch: { avatarUrl: "https://cdn.example.com/b.png" },
    });
    expect(buildBrandingPatch(saved, { ...saved, avatarUrl: "  " })).toEqual({
      ok: true,
      patch: { avatarUrl: null },
    });
  });

  it("rejects an invalid colour or a non-http logo url", () => {
    const saved = toAppearanceDraft(undefined);
    expect(
      buildBrandingPatch(saved, { ...saved, primaryColor: "red" }),
    ).toEqual({ ok: false, error: "color" });
    expect(
      buildBrandingPatch(saved, { ...saved, avatarUrl: "javascript:alert(1)" }),
    ).toEqual({ ok: false, error: "logo" });
    expect(
      buildBrandingPatch(saved, { ...saved, avatarUrl: "not a url" }),
    ).toEqual({ ok: false, error: "logo" });
  });
});
