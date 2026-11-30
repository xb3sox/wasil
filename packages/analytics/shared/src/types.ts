import type { ReactNode } from "react";

export type AllowedPropertyValues = string | number | boolean;

type TrackFunction = (
  event: string,
  data?: Record<string, AllowedPropertyValues>,
) => void;

type IdentifyFunction = (
  userId: string,
  traits?: Record<string, AllowedPropertyValues>,
) => void;

export interface AnalyticsProviderClientStrategy {
  Provider: ({
    children,
  }: {
    children: ReactNode;
    enabled?: boolean;
    /** The page's CSP nonce, for providers that render a <script> tag. */
    nonce?: string;
  }) => ReactNode;
  track: TrackFunction;
  identify: IdentifyFunction;
  reset: () => void;
}

export interface AnalyticsProviderServerStrategy {
  track: TrackFunction;
}
