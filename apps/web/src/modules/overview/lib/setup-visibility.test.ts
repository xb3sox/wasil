import { describe, expect, it } from "vitest";

import {
  isSetupHidden,
  setupHiddenCookie,
  setupHiddenCookieString,
} from "./setup-visibility";

describe("setup checklist visibility cookie", () => {
  it("is one cookie per member and workspace, with a safe name", () => {
    expect(setupHiddenCookie("user_1", "org-a")).toBe(
      "home_setup_hidden_user_1_org-a",
    );
    expect(setupHiddenCookie("user_1", "org-b")).not.toBe(
      setupHiddenCookie("user_1", "org-a"),
    );
    expect(setupHiddenCookie("u;1=x", "o rg")).toBe(
      "home_setup_hidden_u1x_org",
    );
  });

  it("shows the checklist unless it was hidden", () => {
    expect(isSetupHidden(undefined)).toBe(false);
    expect(isSetupHidden("")).toBe(false);
    expect(isSetupHidden("1")).toBe(true);
  });

  it("remembers hiding for a year and forgets it when shown again", () => {
    expect(setupHiddenCookieString("c", true)).toBe(
      "c=1; path=/; max-age=31536000; samesite=lax",
    );
    expect(setupHiddenCookieString("c", false)).toBe(
      "c=; path=/; max-age=0; samesite=lax",
    );
  });
});
