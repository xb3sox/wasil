"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import { ApiError } from "../lib/api-error";
import {
  CRAWL_SLOW_AFTER_MS,
  crawlKey,
  crawlReducer,
  crawlStateFor,
} from "../lib/create-flow";
import { crawlWebsite, sourcesKey } from "../lib/knowledge-api";
import { useApiErrorText } from "./use-api-error-text";
import { useReasonText } from "./use-reason-text";

/**
 * Reads a website into the agent's knowledge, reusing the create flow's crawl
 * state machine (queued, reading, slow, done, failed). Lives with the page so
 * a reading keeps going when the sheet is closed.
 */
export function useWebsiteReader(orgId: string, agentId: string) {
  const queryClient = useQueryClient();
  const errorText = useApiErrorText();
  const reasonText = useReasonText();
  const [state, dispatch] = useReducer(crawlReducer, { status: "idle" });
  const [url, setUrl] = useState<string | null>(null);
  // The worker reads the site; this page only waits. Leaving the page stops
  // the waiting (the reading itself goes on and shows in the list).
  const waiting = useRef<AbortController | null>(null);
  useEffect(() => () => waiting.current?.abort(), []);

  const key = url ? crawlKey(agentId, url) : null;
  const crawl = crawlStateFor(state, key);

  const slowKey = crawl.status === "reading" && !crawl.slow ? crawl.key : null;
  useEffect(() => {
    if (!slowKey) return;
    const timer = setTimeout(
      () => dispatch({ type: "slow", key: slowKey }),
      CRAWL_SLOW_AFTER_MS,
    );
    return () => clearTimeout(timer);
  }, [slowKey]);

  const read = useCallback(
    async (target: string) => {
      const next = crawlKey(agentId, target);
      setUrl(target);
      dispatch({ type: "queue", key: next });
      dispatch({ type: "start", key: next });
      waiting.current?.abort();
      const run = new AbortController();
      waiting.current = run;
      try {
        const result = await crawlWebsite(orgId, agentId, target, run.signal);
        if (result.superseded) {
          // A newer reading of this site took over: it has no result of its
          // own to show, and the refreshed list shows where the site stands.
          dispatch({ type: "reset" });
        } else {
          dispatch({
            type: "succeed",
            key: next,
            pagesCount: result.pagesCount,
            skippedCount: result.skippedCount,
          });
        }
      } catch (error) {
        if (run.signal.aborted) return;
        // A 422 without an error code is the indexer's own reason (English);
        // coded failures (unreachable site, empty site, quota) are mapped.
        const reason =
          error instanceof ApiError && error.status === 422 && !error.code
            ? reasonText(error.message)
            : errorText(error);
        dispatch({ type: "fail", key: next, reason });
      }
      await queryClient.invalidateQueries({
        queryKey: sourcesKey(orgId, agentId),
      });
    },
    [agentId, errorText, orgId, queryClient, reasonText],
  );

  const reset = useCallback(() => {
    dispatch({ type: "reset" });
    setUrl(null);
  }, []);

  return { crawl, url, read, reset };
}
