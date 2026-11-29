import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("~/config/app", () => ({ appConfig: { locale: "ar" } }));
// The package entry also exports React providers; the proxy needs only these.
vi.mock("@workspace/i18n", async () => ({
  config: { locales: ["ar", "en"], defaultLocale: "ar", cookie: "locale" },
  resolveLocale: (await import("../../../packages/i18n/src/locale"))
    .resolveLocale,
}));

const loadProxy = async (cspReportOnly = false) => {
  vi.resetModules();
  vi.doMock("../env.config", () => ({
    default: { CSP_REPORT_ONLY: cspReportOnly, DEFAULT_LOCALE: "ar" },
  }));
  return (await import("./proxy")).proxy;
};

const nonceOf = (csp: string | null) => /'nonce-([^']+)'/.exec(csp ?? "")?.[1];

/** The `(?:ext|...)$` group of a matcher or headers() source. */
const extensions = (source: string) =>
  /\[\.\]\(\?:([^)]+)\)\$/.exec(source)?.[1];

afterEach(() => {
  vi.doUnmock("../env.config");
});

describe("proxy", () => {
  it("sets a fresh nonce CSP on the response and the forwarded request", async () => {
    const proxy = await loadProxy();
    const res = proxy(new NextRequest("http://localhost/en/auth/login"));
    const csp = res.headers.get("content-security-policy");
    const nonce = nonceOf(csp);

    expect(nonce).toBeTruthy();
    expect(csp).toContain("frame-ancestors 'none'");
    expect(res.headers.get("x-middleware-next")).toBe("1");
    // Next reads these overrides to build the request the page renders with.
    expect(res.headers.get("x-middleware-request-x-nonce")).toBe(nonce);
    expect(
      res.headers.get("x-middleware-request-content-security-policy"),
    ).toBe(csp);

    const again = proxy(new NextRequest("http://localhost/en/auth/login"));
    expect(nonceOf(again.headers.get("content-security-policy"))).not.toBe(
      nonce,
    );
  });

  it("keeps the original request headers and locale routing", async () => {
    const proxy = await loadProxy();
    const res = proxy(
      new NextRequest("http://localhost/en", {
        method: "POST",
        headers: { "next-action": "abc", cookie: "a=1" },
        body: "payload",
      }),
    );

    expect(res.headers.get("x-middleware-request-next-action")).toBe("abc");
    expect(res.headers.get("x-middleware-request-cookie")).toBe("a=1");
    expect(res.headers.get("set-cookie")).toContain("locale=en");

    const redirect = proxy(new NextRequest("http://localhost/"));
    expect(redirect.status).toBe(307);
    expect(redirect.headers.get("location")).toBe("http://localhost/ar");
    expect(redirect.headers.get("content-security-policy")).toBeTruthy();
  });

  it("lets other sites frame only the hosted chat page", async () => {
    const proxy = await loadProxy();
    const chat = proxy(new NextRequest("http://localhost/ar/chat/support"));
    const other = proxy(new NextRequest("http://localhost/fr/chat/support"));

    expect(chat.headers.get("content-security-policy")).toContain(
      "frame-ancestors *",
    );
    expect(chat.headers.get("x-frame-options")).toBeNull();
    expect(other.headers.get("x-frame-options")).toBe("DENY");
    expect(other.headers.get("content-security-policy")).toContain(
      "frame-ancestors 'none'",
    );
  });

  it("switches to Report-Only when CSP_REPORT_ONLY is set", async () => {
    const proxy = await loadProxy(true);
    const res = proxy(new NextRequest("http://localhost/en"));

    expect(res.headers.get("content-security-policy")).toBeNull();
    // Framing stays denied while the CSP only reports.
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    const csp = res.headers.get("content-security-policy-report-only");
    expect(nonceOf(csp)).toBeTruthy();
    expect(
      res.headers.get(
        "x-middleware-request-content-security-policy-report-only",
      ),
    ).toBe(csp);
  });

  it("skips exactly the static-file paths that next.config covers", async () => {
    await loadProxy();
    const { config } = await import("./proxy");
    const { FRAME_DENY_SOURCE } = await import("~/lib/security");
    expect(extensions(config.matcher)).toBeTruthy();
    expect(extensions(config.matcher)).toBe(extensions(FRAME_DENY_SOURCE));
  });
});
