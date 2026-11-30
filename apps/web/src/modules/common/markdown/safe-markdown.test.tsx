// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { remarkHtmlAsText, safeHref } from "./policy";
import { SafeMarkdown } from "./safe-markdown";

const render = (source: string, mode?: "static" | "streaming") => {
  const html = renderToStaticMarkup(
    <SafeMarkdown mode={mode}>{source}</SafeMarkdown>,
  );
  const host = document.createElement("div");
  host.innerHTML = html;
  return { html, host };
};

describe("safeHref", () => {
  it.each([
    "https://example.com/a?b=1",
    "http://example.com",
    "mailto:help@example.com",
    "tel:+966500000000",
  ])("allows %s", (href) => {
    expect(safeHref(href)).toBe(new URL(href).href);
  });

  it.each([
    "javascript:alert(1)",
    " JaVaScRiPt:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "irc://irc.example.com/x",
    "blob:https://example.com/1",
    "/relative/path",
    "//evil.example.com",
    "#top",
    undefined,
  ])("refuses %s", (href) => {
    expect(safeHref(href)).toBeNull();
  });
});

describe("remarkHtmlAsText", () => {
  it("turns nested html nodes into text", () => {
    const tree = {
      type: "root",
      children: [
        { type: "html", value: "<div>" },
        { type: "paragraph", children: [{ type: "html", value: "<b>" }] },
      ],
    };
    remarkHtmlAsText()(tree);
    expect(JSON.stringify(tree)).not.toContain('"html"');
  });
});

describe("SafeMarkdown", () => {
  it("never requests a remote tracking image", () => {
    const { html, host } = render(
      "Hi ![x](https://evil.example/?q=secret) and ![ref][p]\n\n[p]: https://evil.example/ref.png",
    );
    expect(host.querySelector("img")).toBeNull();
    expect(html).not.toContain("evil.example");
    expect(html).not.toMatch(/rel="preload"/);
    expect(host.textContent).toContain("x");
  });

  it("refuses data: images", () => {
    const { host } = render("![d](data:image/png;base64,iVBORw0KGgo=)");
    expect(host.querySelector("img")).toBeNull();
  });

  it.each([
    ["javascript", "[x](javascript:alert(1))"],
    ["entity-encoded javascript", "[x](java&#x73;cript:alert(1))"],
    ["data", "[x](data:text/html,<script>alert(1)</script>)"],
    ["reference-style javascript", "[x][r]\n\n[r]: javascript:alert(1)"],
    ["relative", "[x](/api/admin)"],
    ["irc", "[x](irc://irc.example.com/room)"],
  ])("renders a %s link as plain text", (_label, source) => {
    const { host } = render(source);
    expect(host.querySelector("a")).toBeNull();
    expect(host.querySelector("button")).toBeNull();
    expect(host.textContent).toContain("x");
  });

  it.each([
    ["[site](https://example.com/a)", "https://example.com/a"],
    ["<https://example.com/auto>", "https://example.com/auto"],
    ["see https://example.com/bare", "https://example.com/bare"],
    ["[mail](mailto:help@example.com)", "mailto:help@example.com"],
    ["[call](tel:+966500000000)", "tel:+966500000000"],
  ])("renders %s as a hardened external link", (source, href) => {
    const { host } = render(source);
    const link = host.querySelector("a");
    expect(link?.getAttribute("href")).toBe(href);
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer nofollow");
  });

  it.each(["static", "streaming"] as const)(
    "shows raw HTML as text (%s)",
    (mode) => {
      const { host } = render(
        'Hello <b>bold</b> <img src=x onerror="alert(1)"> <script>alert(1)</script>\n\n<div onclick="x()">block</div>',
        mode,
      );
      expect(host.querySelector("b, img, script, [onclick]")).toBeNull();
      expect(host.textContent).toContain("<b>bold</b>");
      expect(host.textContent).toContain('<div onclick="x()">block</div>');
    },
  );

  it("shows a half-streamed tag as text", () => {
    const { host } = render(
      "Loading <img src=https://evil.example/x",
      "streaming",
    );
    expect(host.querySelector("img")).toBeNull();
  });

  it("resolves direction per block", () => {
    const { host } = render(
      "Order Wasil-42 ready\n\nمرحبا، طلبك Wasil-42 جاهز",
    );
    const blocks = [...host.querySelectorAll("[dir]")].map((el) =>
      el.getAttribute("dir"),
    );
    expect(blocks).toContain("ltr");
    expect(blocks).toContain("rtl");
  });
});
