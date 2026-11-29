"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useReducer, useState } from "react";

import {
  CRAWL_SLOW_AFTER_MS,
  crawlKey,
  crawlReducer,
  crawlStateFor,
} from "../lib/create-flow";
import { crawlWebsite, sourcesKey } from "../lib/knowledge-api";
import { useApiErrorText } from "./use-api-error-text";

/**
 * Reads a website into the agent's knowledge, reusing the create flow's crawl
 * state machine (queued, reading, slow, done, failed). Lives with the page so
 * a reading keeps going when the sheet is closed.
 */
export function useWebsiteReader(orgId: string, agentId: string) {
  const queryClient = useQueryClient();
  const errorText = useApiErrorText();
  const [state, dispatch] = useReducer(crawlReducer, { status: "idle" });
  const [url, setUrl] = useState<string | null>(null);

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
      try {
        const result = await crawlWebsite(orgId, agentId, target);
        dispatch({
          type: "succeed",
          key: next,
          pagesCount: result.pagesCount,
          skippedCount: result.skippedCount,
        });
      } catch (error) {
        dispatch({ type: "fail", key: next, reason: errorText(error) });
      }
      await queryClient.invalidateQueries({
        queryKey: sourcesKey(orgId, agentId),
      });
    },
    [agentId, errorText, orgId, queryClient],
  );

  const reset = useCallback(() => {
    dispatch({ type: "reset" });
    setUrl(null);
  }, []);

  return { crawl, url, read, reset };
}
