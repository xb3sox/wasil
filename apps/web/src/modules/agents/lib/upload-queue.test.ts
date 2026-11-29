import { describe, expect, it } from "vitest";

import {
  MAX_CONCURRENT_UPLOADS,
  nextToStart,
  summarize,
  uploadReducer,
} from "./upload-queue";

import type { UploadAction, UploadItem } from "./upload-queue";

const file = (id: string) => ({
  id,
  name: `${id}.pdf`,
  size: 100,
  contentType: "application/pdf",
});

const run = (actions: UploadAction[], from: UploadItem[] = []) =>
  actions.reduce(uploadReducer, from);

const stageOf = (items: UploadItem[], id: string) =>
  items.find((item) => item.id === id)?.stage;

describe("uploadReducer", () => {
  it("walks one file queued, uploading, processing, ready", () => {
    let items = run([{ type: "add", item: file("a") }]);
    expect(stageOf(items, "a")).toBe("queued");

    items = run([{ type: "start", id: "a" }], items);
    expect(stageOf(items, "a")).toBe("uploading");

    items = run([{ type: "progress", id: "a", progress: 41.6 }], items);
    expect(items[0]?.progress).toBe(42);

    items = run([{ type: "uploaded", id: "a", sourceId: "s1" }], items);
    expect(items[0]).toMatchObject({
      stage: "processing",
      progress: 100,
      sourceId: "s1",
    });

    items = run([{ type: "ready", id: "a" }], items);
    expect(stageOf(items, "a")).toBe("ready");
  });

  it("keeps progress between 0 and 100 and ignores it outside uploading", () => {
    let items = run([
      { type: "add", item: file("a") },
      { type: "progress", id: "a", progress: 50 },
    ]);
    expect(items[0]?.progress).toBe(0);
    items = run(
      [
        { type: "start", id: "a" },
        { type: "progress", id: "a", progress: 250 },
      ],
      items,
    );
    expect(items[0]?.progress).toBe(100);
  });

  it("records the reason when an active file fails", () => {
    const items = run([
      { type: "add", item: file("a") },
      { type: "start", id: "a" },
      { type: "fail", id: "a", error: { summary: "Upload failed" } },
    ]);
    expect(items[0]).toMatchObject({
      stage: "failed",
      error: { summary: "Upload failed" },
    });
  });

  it("cancels a queued or uploading file but not one being processed", () => {
    let items = run([
      { type: "add", item: file("a") },
      { type: "add", item: file("b") },
      { type: "add", item: file("c") },
      { type: "start", id: "b" },
      { type: "start", id: "c" },
      { type: "uploaded", id: "c", sourceId: "s3" },
      { type: "cancel", id: "a" },
      { type: "cancel", id: "b" },
      { type: "cancel", id: "c" },
    ]);
    expect(stageOf(items, "a")).toBe("canceled");
    expect(stageOf(items, "b")).toBe("canceled");
    expect(stageOf(items, "c")).toBe("processing");
    items = run([{ type: "ready", id: "c" }], items);
    expect(stageOf(items, "c")).toBe("ready");
  });

  it("retries an upload failure from the start", () => {
    const items = run([
      { type: "add", item: file("a") },
      { type: "start", id: "a" },
      { type: "fail", id: "a", error: { summary: "x" } },
      { type: "retry", id: "a" },
    ]);
    expect(items[0]).toMatchObject({
      stage: "queued",
      progress: 0,
      error: null,
    });
  });

  it("retries a processing failure without uploading again", () => {
    const items = run([
      { type: "add", item: file("a") },
      { type: "start", id: "a" },
      { type: "uploaded", id: "a", sourceId: "s1" },
      { type: "fail", id: "a", error: { summary: "x", detail: "bad pdf" } },
      { type: "retry", id: "a" },
    ]);
    expect(items[0]).toMatchObject({
      stage: "processing",
      sourceId: "s1",
      error: null,
    });
  });

  it("retries a canceled file and ignores retry on a ready one", () => {
    let items = run([
      { type: "add", item: file("a") },
      { type: "cancel", id: "a" },
      { type: "retry", id: "a" },
    ]);
    expect(stageOf(items, "a")).toBe("queued");
    items = run(
      [
        { type: "start", id: "a" },
        { type: "uploaded", id: "a", sourceId: "s" },
        { type: "ready", id: "a" },
        { type: "retry", id: "a" },
      ],
      items,
    );
    expect(stageOf(items, "a")).toBe("ready");
  });

  it("removes finished files but never one in flight", () => {
    const items = run([
      { type: "add", item: file("a") },
      { type: "add", item: file("b") },
      { type: "start", id: "a" },
      { type: "remove", id: "a" },
      { type: "remove", id: "b" },
    ]);
    expect(items.map((item) => item.id)).toEqual(["a"]);
  });

  it("clears only the ready files", () => {
    const items = run([
      { type: "add", item: file("a") },
      { type: "add", item: file("b") },
      { type: "start", id: "a" },
      { type: "uploaded", id: "a", sourceId: "s" },
      { type: "ready", id: "a" },
      { type: "clearFinished" },
    ]);
    expect(items.map((item) => item.id)).toEqual(["b"]);
  });
});

describe("nextToStart", () => {
  it("fills free slots with the oldest queued files", () => {
    const items = run(
      ["a", "b", "c", "d"].map((id) => ({
        type: "add" as const,
        item: file(id),
      })),
    );
    expect(nextToStart(items).map((item) => item.id)).toEqual(
      ["a", "b", "c", "d"].slice(0, MAX_CONCURRENT_UPLOADS),
    );

    const running = run([{ type: "start", id: "a" }], items);
    expect(nextToStart(running).map((item) => item.id)).toEqual(
      ["b", "c", "d"].slice(0, MAX_CONCURRENT_UPLOADS - 1),
    );

    const full = run(
      [
        { type: "start", id: "a" },
        { type: "start", id: "b" },
      ],
      items,
    );
    expect(nextToStart(full)).toEqual([]);
  });
});

describe("summarize", () => {
  it("counts ready, failed and still-working files", () => {
    const items = run([
      { type: "add", item: file("a") },
      { type: "add", item: file("b") },
      { type: "add", item: file("c") },
      { type: "start", id: "a" },
      { type: "uploaded", id: "a", sourceId: "s" },
      { type: "ready", id: "a" },
      { type: "start", id: "b" },
      { type: "fail", id: "b", error: { summary: "x" } },
    ]);
    expect(summarize(items)).toEqual({ ready: 1, failed: 1, active: 1 });
  });
});
