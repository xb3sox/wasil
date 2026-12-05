import { DEFAULT_TIME_ZONE } from "../constants/appointments";

/** True for an IANA zone id this runtime knows (e.g. "Asia/Riyadh"). */
export function isValidTimeZone(zone: string): boolean {
  if (!zone.trim()) return false;
  try {
    return (
      new Intl.DateTimeFormat("en-US", { timeZone: zone }).resolvedOptions()
        .timeZone !== ""
    );
  } catch {
    return false;
  }
}

/**
 * The canonical zone id of `zone` when valid, else `fallback` when valid
 * (e.g. the workspace zone), else the platform default.
 */
export function resolveTimeZone(
  zone: string | null | undefined,
  fallback?: string | null,
): string {
  for (const candidate of [zone, fallback]) {
    const trimmed = candidate?.trim();
    if (trimmed && isValidTimeZone(trimmed)) {
      return new Intl.DateTimeFormat("en-US", {
        timeZone: trimmed,
      }).resolvedOptions().timeZone;
    }
  }
  return DEFAULT_TIME_ZONE;
}
