import { describe, expect, it } from "vitest";

import { DEPLOY_CHANNELS, deployChannelFromHash } from "./deploy";
import { filterSources, knowledgeFreshness } from "./knowledge";

const source = (
  overrides: Partial<{
    name: string;
    type: string;
    status: string;
    updatedAt: string;
  }> = {},
) => ({
  name: "Prices",
  type: "text",
  status: "ready",
  updatedAt: "2026-12-01T12:00:00Z",
  ...overrides,
});

describe("filterSources", () => {
  const sources = [
    source({ name: "https://Example.com", type: "url" }),
    source({ name: "menu.pdf", type: "file" }),
    source({ name: "Opening hours" }),
    source({ name: "FAQ", type: "qa" }),
  ];

  it("keeps everything with no search and every type", () => {
    expect(filterSources(sources, { query: "  ", kind: "all" })).toEqual(
      sources,
    );
  });

  it("matches the name case-insensitively", () => {
    expect(
      filterSources(sources, { query: "example", kind: "all" }).map(
        (item) => item.name,
      ),
    ).toEqual(["https://Example.com"]);
  });

  it("filters by kind, treating unknown types as text", () => {
    expect(
      filterSources([...sources, source({ name: "x", type: "inline" })], {
        query: "",
        kind: "text",
      }).map((item) => item.name),
    ).toEqual(["Opening hours", "x"]);
  });

  it("combines search and kind", () => {
    expect(filterSources(sources, { query: "menu", kind: "qa" })).toEqual([]);
  });
});

describe("knowledgeFreshness", () => {
  it("is empty with no sources", () => {
    expect(knowledgeFreshness([])).toEqual({ kind: "empty" });
  });

  it("is pending while nothing is ready", () => {
    expect(knowledgeFreshness([source({ status: "indexing" })])).toEqual({
      kind: "pending",
    });
  });

  it("reports the newest ready source's update time", () => {
    expect(
      knowledgeFreshness([
        source({ updatedAt: "2026-11-01T00:00:00Z" }),
        source({ updatedAt: "2026-12-03T00:00:00Z" }),
        source({ status: "failed", updatedAt: "2026-12-06T00:00:00Z" }),
      ]),
    ).toEqual({ kind: "synced", at: "2026-12-03T00:00:00Z" });
  });
});

describe("deployChannelFromHash", () => {
  it("lists the website widget first", () => {
    expect(DEPLOY_CHANNELS[0]).toBe("website");
  });

  it("opens WhatsApp for the old channels link", () => {
    expect(deployChannelFromHash("#channels")).toBe("whatsapp");
  });

  it("defaults to the website widget", () => {
    expect(deployChannelFromHash("")).toBe("website");
    expect(deployChannelFromHash("#other")).toBe("website");
  });
});
