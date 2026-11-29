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
  const queryClient = useQueryClient();
  const [items, dispatch] = useReducer(uploadReducer, []);
  const controllers = useRef(new Map<string, AbortController>());
  const inFlight = useRef(new Set<string>());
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
          detail: error.message || undefined,
        };
      }
      return { summary: errorText(error) };
    },
    [errorText, t],
  );

  const runProcess = useCallback(
    async (item: UploadItem) => {
      if (!item.sourceId) return;
      try {
        await processSource(orgId, agentId, item.sourceId);
        // Release the slot before the state change, so a retry clicked right
        // after the failure is not skipped as "already running".
        inFlight.current.delete(item.id);
        dispatch({ type: "ready", id: item.id });
      } catch (error) {
        inFlight.current.delete(item.id);
        dispatch({ type: "fail", id: item.id, error: processFailure(error) });
      }
      void refreshSources();
    },
    [agentId, orgId, processFailure, refreshSources],
  );

  const runUpload = useCallback(
    async (item: UploadItem) => {
      const file = files.current.get(item.id);
      const controller = new AbortController();
      controllers.current.set(item.id, controller);
      let createdSourceId: string | null = null;
      try {
        if (!file) throw new Error("File is no longer available");
        const check = checkKnowledgeFile(file);
        if (!check.ok) throw new Error("File is not accepted");
        const { sourceId, uploadUrl } = await requestUpload(
          orgId,
          agentId,
          { name: file.name, size: file.size, contentType: check.contentType },
          controller.signal,
        );
        createdSourceId = sourceId;
        await putFile(
          uploadUrl,
          file,
          check.contentType,
          (progress) => dispatch({ type: "progress", id: item.id, progress }),
          controller.signal,
        );
        dispatch({ type: "uploaded", id: item.id, sourceId });
        createdSourceId = null;
        await runProcess({ ...item, sourceId });
      } catch (error) {
        // The server made a source row when it handed out the URL; without
        // the file it would sit "processing" for ever.
        if (createdSourceId) {
          await deleteSource(orgId, agentId, createdSourceId).catch(
            () => undefined,
          );
          await refreshSources();
        }
        if (!controller.signal.aborted) {
          inFlight.current.delete(item.id);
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
        controllers.current.delete(item.id);
      }
    },
    [agentId, errorText, orgId, refreshSources, runProcess, t],
  );

  // Start whatever may start: queued files while a slot is free, and files
  // that reached the server but need processing again after a retry.
  useEffect(() => {
    for (const item of nextToStart(items)) {
      if (inFlight.current.has(item.id)) continue;
      inFlight.current.add(item.id);
      dispatch({ type: "start", id: item.id });
      void runUpload(item).finally(() => inFlight.current.delete(item.id));
    }
    for (const item of items) {
      if (
        item.stage === "processing" &&
        item.sourceId &&
        !inFlight.current.has(item.id)
      ) {
        inFlight.current.add(item.id);
        void runProcess(item).finally(() => inFlight.current.delete(item.id));
      }
    }
  }, [items, runProcess, runUpload]);

  useEffect(() => {
    const running = controllers.current;
    return () => {
      for (const controller of running.values()) controller.abort();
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
    controllers.current.get(id)?.abort();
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
