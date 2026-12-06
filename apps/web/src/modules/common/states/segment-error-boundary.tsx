"use client";

import { catchError } from "next/error";

import { SegmentError } from "~/modules/common/states/segment-error";

import type { ErrorInfo } from "next/error";

/**
 * The segment `error.tsx` UI as a component, for work a layout renders
 * itself: `error.tsx` only wraps a layout's `children`, not the layout.
 */
export const SegmentErrorBoundary = catchError(
  (_props: object, { error, retry }: ErrorInfo) => (
    <SegmentError
      error={error instanceof Error ? error : new Error(String(error))}
      retry={retry}
    />
  ),
);
