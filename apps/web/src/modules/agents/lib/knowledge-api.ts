import * as z from "zod";

import { toApiError } from "./api-error";

import type { KnowledgeUploadType } from "@workspace/shared/constants";

/** Typed calls to the agent's `/sources` API. Failures throw `ApiError`. */

export const sourceSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  status: z.string(),
  totalChunks: z.number(),
  totalTokens: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  lastError: z.string().nullable().optional(),
});

export type KnowledgeSource = z.infer<typeof sourceSchema>;

const sourcesSchema = z.object({ sources: z.array(sourceSchema) });

const crawlResultSchema = z.object({
  pagesCount: z.number(),
  skippedCount: z.number(),
});

const uploadUrlSchema = z.object({
  sourceId: z.string(),
  uploadUrl: z.string().url(),
});

const inlineResultSchema = z.object({ sourceId: z.string() });

export const sourcesKey = (orgId: string, agentId: string) =>
  ["sources", orgId, agentId] as const;

const base = (orgId: string, agentId: string) =>
  `/api/organizations/${orgId}/agents/${agentId}/sources`;

const json = {
  credentials: "include",
  headers: { "content-type": "application/json" },
} as const;

export async function fetchSources(orgId: string, agentId: string) {
  const res = await fetch(base(orgId, agentId), { credentials: "include" });
  if (!res.ok) throw await toApiError(res);
  return sourcesSchema.parse(await res.json()).sources;
}

export async function crawlWebsite(
  orgId: string,
  agentId: string,
  url: string,
) {
  const res = await fetch(`${base(orgId, agentId)}/crawl`, {
    ...json,
    method: "POST",
    body: JSON.stringify({ url }),
  });
  if (!res.ok) throw await toApiError(res);
  return crawlResultSchema.parse(await res.json());
}

export interface InlineSourceInput {
  name: string;
  type: "text" | "qa";
  contentType: "text/plain" | "application/x-qa+json";
  content: string;
}

/**
 * Adds a text or Q&A source and waits for it to be indexed. The API answers
 * 422 with the reason when indexing failed; the half-made source is removed so
 * a corrected resubmit does not leave a failed copy behind.
 */
export async function addInlineSource(
  orgId: string,
  agentId: string,
  input: InlineSourceInput,
) {
  const res = await fetch(`${base(orgId, agentId)}/inline`, {
    ...json,
    method: "POST",
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const failedSourceId = await res
      .clone()
      .json()
      .then((body) => inlineResultSchema.safeParse(body))
      .then((parsed) => (parsed.success ? parsed.data.sourceId : null))
      .catch(() => null);
    if (res.status === 422 && failedSourceId) {
      await deleteSource(orgId, agentId, failedSourceId).catch(() => undefined);
    }
    throw await toApiError(res);
  }
}

export async function requestUpload(
  orgId: string,
  agentId: string,
  file: { name: string; size: number; contentType: KnowledgeUploadType },
  signal: AbortSignal,
) {
  const res = await fetch(`${base(orgId, agentId)}/upload-url`, {
    ...json,
    method: "POST",
    signal,
    body: JSON.stringify({
      filename: file.name,
      contentType: file.contentType,
      sizeBytes: file.size,
    }),
  });
  if (!res.ok) throw await toApiError(res);
  return uploadUrlSchema.parse(await res.json());
}

/** A PUT to the storage URL that did not succeed. */
export class StorageUploadError extends Error {
  constructor(readonly status: number) {
    super(`Upload failed (${status})`);
    this.name = "StorageUploadError";
  }
}

/**
 * Uploads with XMLHttpRequest because `fetch` cannot report upload progress.
 * Aborting the signal cancels the transfer and rejects with an AbortError.
 */
export function putFile(
  url: string,
  file: File,
  contentType: string,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(canceledUpload());
      return;
    }
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    signal.addEventListener("abort", onAbort, { once: true });
    const settle = (finish: () => void) => {
      signal.removeEventListener("abort", onAbort);
      finish();
    };

    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", contentType);
    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) {
        onProgress((event.loaded / event.total) * 100);
      }
    });
    xhr.addEventListener("load", () =>
      settle(() => {
        if (xhr.status >= 200 && xhr.status < 300) resolve();
        else reject(new StorageUploadError(xhr.status));
      }),
    );
    xhr.addEventListener("error", () =>
      settle(() => reject(new TypeError("Network error while uploading"))),
    );
    xhr.addEventListener("abort", () => settle(() => reject(canceledUpload())));
    xhr.send(file);
  });
}

const canceledUpload = () => new DOMException("Upload canceled", "AbortError");

/** Reads and indexes an uploaded file; answers when it is done. */
export async function processSource(
  orgId: string,
  agentId: string,
  sourceId: string,
) {
  const res = await fetch(`${base(orgId, agentId)}/${sourceId}/process`, {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) throw await toApiError(res);
}

export async function deleteSource(
  orgId: string,
  agentId: string,
  sourceId: string,
) {
  const res = await fetch(`${base(orgId, agentId)}/${sourceId}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!res.ok) throw await toApiError(res);
}
