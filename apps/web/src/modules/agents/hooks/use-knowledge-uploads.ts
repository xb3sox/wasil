"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useReducer, useRef } from "react";

import { useTranslation } from "@workspace/i18n";

import { ApiError } from "../lib/api-error";
import { checkKnowledgeFile } from "../lib/knowledge";
import {
  deleteSource,
  processSource,
  putFile,
  requestUpload,
  sourcesKey,
} from "../lib/knowledge-api";
import { nextToStart, uploadReducer } from "../lib/upload-queue";
import { useApiErrorText } from "./use-api-error-text";
import { useReasonText } from "./use-reason-text";

import type { UploadError, UploadItem } from "../lib/upload-queue";

export interface RejectedFile {
  name: string;
  reason: "type" | "size" | "empty";
}

/**
 * Runs the file pipeline for an agent: ask for an upload URL, send the file
 * (with progress, cancelable), then have the server read and index it. The
 * state lives with the page, not the sheet, so closing the sheet does not
 * stop uploads.
 */
export function useKnowledgeUploads(orgId: string, agentId: string) {
  const { t } = useTranslation("dashboard");
  const errorText = useApiErrorText();
  const reasonText = useReasonText();
  const queryClient = useQueryClient();
  const [items, dispatch] = useReducer(uploadReducer, []);
  // One controller per file while it is running. It doubles as the "already
  // running" marker, and a finished or canceled run only releases its own, so a
  // retry started before the old run has cleaned up is never blocked or stolen.
  const runs = useRef(new Map<string, AbortController>());
  const files = useRef(new Map<string, File>());
  const counter = useRef(0);

  const refreshSources = useCallback(
    () =>
      queryClient.invalidateQueries({ queryKey: sourcesKey(orgId, agentId) }),
    [agentId, orgId, queryClient],
  );

  const processFailure = useCallback(
    (error: unknown): UploadError => {
      if (error instanceof ApiError && error.status === 422) {
        return {
          summary: t("agents.sources.files.processFailed"),
          detail: reasonText(error.message) || undefined,
        };
      }
      return { summary: errorText(error) };
    },
    [errorText, reasonText, t],
  );

  const release = useCallback((id: string, run: AbortController) => {
    if (runs.current.get(id) === run) runs.current.delete(id);
  }, []);

  const runProcess = useCallback(
    async (item: UploadItem, run: AbortController) => {
      if (!item.sourceId) return;
      try {
        // The server queues the file and the worker indexes it; this waits
        // until the source is ready or failed.
        await processSource(orgId, agentId, item.sourceId, run.signal);
        // Release before the state change, so a retry clicked right after is
        // not skipped as "already running".
        release(item.id, run);
        dispatch({ type: "ready", id: item.id });
      } catch (error) {
        release(item.id, run);
        // Stopped waiting (canceled, or the page went away): the source keeps
        // its own status in the list.
        if (!run.signal.aborted) {
          dispatch({ type: "fail", id: item.id, error: processFailure(error) });
        }
      }
      void refreshSources();
    },
    [agentId, orgId, processFailure, refreshSources, release],
  );

  const runUpload = useCallback(
    async (item: UploadItem, run: AbortController) => {
      const file = files.current.get(item.id);
      let createdSourceId: string | null = null;
      try {
        if (!file) throw new Error("File is no longer available");
        const check = checkKnowledgeFile(file);
        if (!check.ok) throw new Error("File is not accepted");
        // Not abortable: the server makes a source row when it answers, and
        // we need its id to clean up if the file is canceled meanwhile.
        const { sourceId, uploadUrl } = await requestUpload(orgId, agentId, {
          name: file.name,
          size: file.size,
          contentType: check.contentType,
        });
        createdSourceId = sourceId;
        await putFile(
          uploadUrl,
          file,
          check.contentType,
          (progress) => dispatch({ type: "progress", id: item.id, progress }),
          run.signal,
        );
        // From here a retry only needs the source id, not the file.
        files.current.delete(item.id);
        dispatch({ type: "uploaded", id: item.id, sourceId });
        createdSourceId = null;
        await runProcess({ ...item, sourceId }, run);
      } catch (error) {
        // Without the file the row would sit "processing" for ever.
        if (createdSourceId) {
          await deleteSource(orgId, agentId, createdSourceId).catch(
            () => undefined,
          );
          void refreshSources();
        }
        if (!run.signal.aborted) {
          release(item.id, run);
          dispatch({
            type: "fail",
            id: item.id,
            error:
              error instanceof ApiError
                ? { summary: errorText(error) }
                : { summary: t("agents.sources.files.uploadFailed") },
          });
        }
      } finally {
        release(item.id, run);
      }
    },
    [agentId, errorText, orgId, refreshSources, release, runProcess, t],
  );

  // Start whatever may start: queued files while a slot is free, and files
  // that reached the server but need processing again after a retry.
  useEffect(() => {
    for (const item of nextToStart(items)) {
      if (runs.current.has(item.id)) continue;
      const run = new AbortController();
      runs.current.set(item.id, run);
      dispatch({ type: "start", id: item.id });
      void runUpload(item, run);
    }
    for (const item of items) {
      if (
        item.stage === "processing" &&
        item.sourceId &&
        !runs.current.has(item.id)
      ) {
        const run = new AbortController();
        runs.current.set(item.id, run);
        void runProcess(item, run);
      }
    }
  }, [items, runProcess, runUpload]);

  useEffect(() => {
    const running = runs.current;
    return () => {
      for (const run of running.values()) run.abort();
    };
  }, []);

  /** Queues the files the server accepts and returns the ones it does not. */
  const addFiles = useCallback((list: readonly File[]): RejectedFile[] => {
    const rejected: RejectedFile[] = [];
    for (const file of list) {
      const check = checkKnowledgeFile(file);
      if (!check.ok) {
        rejected.push({ name: file.name, reason: check.reason });
        continue;
      }
      counter.current += 1;
      const id = `upload-${counter.current}`;
      files.current.set(id, file);
      dispatch({
        type: "add",
        item: {
          id,
          name: file.name,
          size: file.size,
          contentType: check.contentType,
        },
      });
    }
    return rejected;
  }, []);

  const cancel = useCallback((id: string) => {
    runs.current.get(id)?.abort();
    // Free the file now: a retry must be able to start while the canceled run
    // is still cleaning up after itself.
    runs.current.delete(id);
    dispatch({ type: "cancel", id });
  }, []);

  const remove = useCallback((id: string) => {
    files.current.delete(id);
    dispatch({ type: "remove", id });
  }, []);

  return {
    items,
    addFiles,
    cancel,
    retry: (id: string) => dispatch({ type: "retry", id }),
    remove,
    clearFinished: () => dispatch({ type: "clearFinished" }),
  };
}
