"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@workspace/ui-web/skeleton";

/**
 * The chart loads in its own chunk after the page is interactive, so Recharts
 * stays out of the Home's first-load bundle and the server never renders it
 * (no hydration mismatch from measured sizes). The summary and table next to
 * it are server-rendered.
 */
export const ConversationsChart = dynamic(
  () => import("./conversations-chart"),
  { ssr: false, loading: () => <Skeleton className="h-56 w-full" /> },
);
