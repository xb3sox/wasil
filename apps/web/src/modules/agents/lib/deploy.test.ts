import { describe, expect, it } from "vitest";

import {
  buildEmbedSnippet,
  buildHostedChatUrl,
  isValidDomain,
  normalizeDomainInput,
} from "./deploy";

describe("deploy helpers", () => {
  it("builds the exact tag widget.js reads", () => {
    const snippet = buildEmbedSnippet("https://app.example.com", "agt_1");
    expect(snippet).toContain('src="https://app.example.com/widget.js"');
    expect(snippet).toContain('data-agent-id="agt_1"');
    expect(snippet.startsWith("<script")).toBe(true);
    expect(snippet.endsWith("></script>")).toBe(true);
  });

  it("builds the hosted chat url with the locale prefix", () => {
    expect(buildHostedChatUrl("https://x.io", "ar", "acme", "support")).toBe(
      "https://x.io/ar/chat/acme/support",
    );
  });

  it("normalises pasted urls to a bare host", () => {
    expect(normalizeDomainInput(" HTTPS://Shop.Example.com/path?a=1 ")).toBe(
      "shop.example.com",
    );
    expect(normalizeDomainInput("localhost:3000/")).toBe("localhost:3000");
    expect(normalizeDomainInput("https://example.com:443/x")).toBe(
      "example.com",
    );
    expect(normalizeDomainInput("http://example.com:8080")).toBe(
      "example.com:8080",
    );
  });

  it("validates like the API", () => {
    for (const ok of [
      "example.com",
      "*.example.com",
      "localhost:3000",
      "a.b.example.sa",
    ]) {
      expect(isValidDomain(ok)).toBe(true);
    }
    for (const bad of ["", "com", "exa mple.com", "*.", "http://x.com"]) {
      expect(isValidDomain(bad)).toBe(false);
    }
  });
});
