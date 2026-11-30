/**
 * State of the files being added: queued, uploading (with progress),
 * processing (the server reads and indexes it), then ready or failed. Pure, so
 * the transitions are tested without a browser.
 */

export type UploadStage =
  | "queued"
  | "uploading"
  | "processing"
  | "ready"
  | "failed"
  | "canceled";

export interface UploadError {
  summary: string;
  /** The server's own reason, shown as-is when there is one. */
  detail?: string;
}

export interface UploadItem {
  id: string;
  name: string;
  size: number;
  contentType: string;
  stage: UploadStage;
  /** 0 to 100 while uploading. */
  progress: number;
  /** Set once the upload finished and a source exists on the server. */
  sourceId: string | null;
  error: UploadError | null;
}

export type UploadAction =
  | {
      type: "add";
      item: Pick<UploadItem, "id" | "name" | "size" | "contentType">;
    }
  | { type: "start"; id: string }
  | { type: "progress"; id: string; progress: number }
  | { type: "uploaded"; id: string; sourceId: string }
  | { type: "ready"; id: string }
  | { type: "fail"; id: string; error: UploadError }
  | { type: "cancel"; id: string }
  | { type: "retry"; id: string }
  | { type: "remove"; id: string }
  | { type: "clearFinished" };

/** Uploads running at once; the rest wait their turn. */
export const MAX_CONCURRENT_UPLOADS = 2;

export function isActive(item: UploadItem): boolean {
  return item.stage === "uploading" || item.stage === "processing";
}

/** The queued items that may start now, oldest first. */
export function nextToStart(items: readonly UploadItem[]): UploadItem[] {
  const free = MAX_CONCURRENT_UPLOADS - items.filter(isActive).length;
  if (free <= 0) return [];
  return items.filter((item) => item.stage === "queued").slice(0, free);
}

function update(
  items: UploadItem[],
  id: string,
  change: (item: UploadItem) => UploadItem | null,
): UploadItem[] {
  return items.flatMap((item) => {
    if (item.id !== id) return [item];
    const next = change(item);
    return next ? [next] : [];
  });
}

export function uploadReducer(
  items: UploadItem[],
  action: UploadAction,
): UploadItem[] {
  switch (action.type) {
    case "add":
      return [
        ...items,
        {
          ...action.item,
          stage: "queued",
          progress: 0,
          sourceId: null,
          error: null,
        },
      ];
    case "start":
      return update(items, action.id, (item) =>
        item.stage === "queued"
          ? { ...item, stage: "uploading", progress: 0, error: null }
          : item,
      );
    case "progress":
      return update(items, action.id, (item) =>
        item.stage === "uploading"
          ? {
              ...item,
              progress: Math.min(100, Math.max(0, Math.round(action.progress))),
            }
          : item,
      );
    case "uploaded":
      return update(items, action.id, (item) =>
        item.stage === "uploading"
          ? {
              ...item,
              stage: "processing",
              progress: 100,
              sourceId: action.sourceId,
            }
          : item,
      );
    case "ready":
      return update(items, action.id, (item) =>
        item.stage === "processing" ? { ...item, stage: "ready" } : item,
      );
    case "fail":
      return update(items, action.id, (item) =>
        isActive(item)
          ? { ...item, stage: "failed", error: action.error }
          : item,
      );
    case "cancel":
      // Only an upload can be canceled: once the server is processing, it runs.
      return update(items, action.id, (item) =>
        item.stage === "queued" || item.stage === "uploading"
          ? { ...item, stage: "canceled", error: null }
          : item,
      );
    case "retry":
      // A file that reached the server is processed again; any other starts over.
      return update(items, action.id, (item) => {
        if (item.stage !== "failed" && item.stage !== "canceled") return item;
        return item.sourceId
          ? { ...item, stage: "processing", error: null }
          : { ...item, stage: "queued", progress: 0, error: null };
      });
    case "remove":
      return update(items, action.id, (item) => (isActive(item) ? item : null));
    case "clearFinished":
      return items.filter((item) => item.stage !== "ready");
  }
}

/** Counts for the polite live region. */
export function summarize(items: readonly UploadItem[]) {
  return {
    ready: items.filter((item) => item.stage === "ready").length,
    failed: items.filter((item) => item.stage === "failed").length,
    active: items.filter((item) => item.stage === "queued" || isActive(item))
      .length,
  };
}
