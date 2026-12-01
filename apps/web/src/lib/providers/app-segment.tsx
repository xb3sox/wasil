import { APP_NAMESPACES } from "./namespaces";
import { SessionProviders } from "./session";
import { SegmentTranslations } from "./translations";

/**
 * Wraps the signed-in, auth and utility segments: their translation
 * namespaces plus the session-bound providers the marketing pages skip.
 */
export const AppSegmentProviders = ({
  children,
}: {
  children: React.ReactNode;
}) => (
  <SegmentTranslations namespaces={APP_NAMESPACES}>
    <SessionProviders>{children}</SessionProviders>
  </SegmentTranslations>
);
