import { describe, expect, it } from "vitest";

import {
  mergeBranding,
  publicBranding,
  resolveAllowHidePoweredBy,
} from "./branding";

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

describe("publicBranding", () => {
  it("forces the badge on when the plan may not hide it", () => {
    expect(
      publicBranding({ primaryColor: "#112233", showPoweredBy: false }, false),
    ).toEqual({ primaryColor: "#112233", showPoweredBy: true });
  });

  it("keeps a hidden badge on plans that may hide it", () => {
    expect(publicBranding({ showPoweredBy: false }, true)).toEqual({
      showPoweredBy: false,
    });
  });

  it("defaults missing branding to the right corner with the badge", () => {
    expect(publicBranding(null, true)).toEqual({
      position: "bottom-right",
      showPoweredBy: true,
    });
  });
});

describe("resolveAllowHidePoweredBy", () => {
  it("returns the plan entitlement when the lookup succeeds", async () => {
    await expect(resolveAllowHidePoweredBy(async () => true)).resolves.toBe(
      true,
    );
  });

  it("forces the badge on when the lookup fails", async () => {
    await expect(
      resolveAllowHidePoweredBy(async () => {
        throw new Error("billing down");
      }),
    ).resolves.toBe(false);
  });
});
