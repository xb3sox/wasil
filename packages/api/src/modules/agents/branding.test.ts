import { describe, expect, it } from "vitest";

import { mergeBranding } from "./branding";

describe("mergeBranding", () => {
  it("keeps saved fields the patch does not name", () => {
    expect(
      mergeBranding(
        { primaryColor: "#112233", language: "ar", showPoweredBy: true },
        { position: "bottom-left" },
      ),
    ).toEqual({
      primaryColor: "#112233",
      language: "ar",
      showPoweredBy: true,
      position: "bottom-left",
    });
  });

  it("removes the logo when the patch sends null", () => {
    expect(
      mergeBranding(
        { avatarUrl: "https://cdn.example.com/a.png", primaryColor: "#112233" },
        { avatarUrl: null },
      ),
    ).toEqual({ primaryColor: "#112233" });
  });

  it("sets the language last and accepts no saved branding", () => {
    expect(
      mergeBranding(null, { avatarUrl: "https://x.example/l.png" }, "en"),
    ).toEqual({ avatarUrl: "https://x.example/l.png", language: "en" });
  });
});
