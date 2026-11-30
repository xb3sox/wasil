import { afterEach, describe, expect, it, vi } from "vitest";

import { crawlWebsite } from "./knowledge-api";

const source = {
  id: "src-1",
  name: "https://acme.example/",
  type: "url",
  status: "ready",
  totalChunks: 4,
  totalTokens: 40,
  createdAt: "2026-11-30T10:00:00.000Z",
  updatedAt: "2026-11-30T10:05:00.000Z",
  metadata: { pagesCount: 2, skippedCount: 1, siteTitle: "Acme B" },
  lastError: null,
};

/** The crawl API queues job-a; the status check answers with `status`. */
function stubApi(status: Record<string, unknown>) {
  const fetchMock = vi.fn<(url: string) => Promise<Response>>(async (url) => {
    const body = url.endsWith("/crawl")
      ? { jobId: "job-a", sourceId: "src-1", status: "queued" }
      : status;
    return new Response(JSON.stringify(body), {
      status: url.endsWith("/crawl") ? 202 : 200,
      headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("crawlWebsite", () => {
  it("reports the reading's own counts and title when its job completed", async () => {
    const fetchMock = stubApi({
      source,
      job: { id: "job-a", status: "completed", error: null },
      superseded: false,
    });
    await expect(
      crawlWebsite("org-1", "agent-1", "https://acme.example/"),
    ).resolves.toEqual({
      superseded: false,
      pagesCount: 2,
      skippedCount: 1,
      siteTitle: "Acme B",
    });
    expect(fetchMock.mock.calls[1]?.[0]).toContain("?jobId=job-a");
  });

  it("has no result to show when a newer reading took over", async () => {
    stubApi({
      source,
      job: { id: "job-a", status: "completed", error: null },
      superseded: true,
    });
    await expect(
      crawlWebsite("org-1", "agent-1", "https://acme.example/"),
    ).resolves.toEqual({ superseded: true });
  });
});
