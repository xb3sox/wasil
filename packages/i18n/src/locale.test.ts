import { describe, expect, it } from "vitest";

import { getCookieValue, resolveLocale } from "./locale";

const base = { locales: ["ar", "en"], defaultLocale: "ar" } as const;

describe("resolveLocale", () => {
  it("falls back to the default locale", () => {
    expect(resolveLocale({ ...base })).toBe("ar");
    expect(resolveLocale({ ...base, acceptLanguage: "fr-FR,de" })).toBe("ar");
    expect(resolveLocale({ ...base, defaultLocale: "en" })).toBe("en");
  });

  it("uses Accept-Language by q-value, matching the base language", () => {
    expect(resolveLocale({ ...base, acceptLanguage: "en-US,en;q=0.9" })).toBe(
      "en",
    );
    expect(
      resolveLocale({ ...base, acceptLanguage: "fr,en;q=0.5,ar;q=0.8" }),
    ).toBe("ar");
    expect(resolveLocale({ ...base, acceptLanguage: "en;q=0,fr" })).toBe("ar");
  });

  it("prefers the cookie over Accept-Language", () => {
    expect(resolveLocale({ ...base, cookie: "en", acceptLanguage: "ar" })).toBe(
      "en",
    );
  });

  it("ignores an unsupported or garbage cookie", () => {
    expect(resolveLocale({ ...base, cookie: "fr", acceptLanguage: "en" })).toBe(
      "en",
    );
    expect(resolveLocale({ ...base, cookie: "en." })).toBe("ar");
  });

  it("prefers the URL prefix over the cookie and Accept-Language", () => {
    const ctx = { cookie: "ar", acceptLanguage: "ar" };
    expect(resolveLocale({ ...base, ...ctx, pathname: "/en" })).toBe("en");
    expect(resolveLocale({ ...base, ...ctx, pathname: "/en/pricing" })).toBe(
      "en",
    );
    expect(
      resolveLocale({ ...base, cookie: "en", pathname: "/ar/dashboard" }),
    ).toBe("ar");
  });

  it("does not treat lookalike segments as a prefix", () => {
    expect(resolveLocale({ ...base, cookie: "en", pathname: "/english" })).toBe(
      "en",
    );
    expect(resolveLocale({ ...base, pathname: "/enterprise" })).toBe("ar");
  });
});

describe("getCookieValue", () => {
  it("reads a named cookie from a header", () => {
    expect(getCookieValue("a=1; locale=en; b=2", "locale")).toBe("en");
    expect(getCookieValue("xlocale=en", "locale")).toBeUndefined();
    expect(getCookieValue(null, "locale")).toBeUndefined();
  });
});
