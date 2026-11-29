/**
 * Date helpers shared by the leads and appointments screens. Formatting goes
 * through `Intl` with the active UI language, like the rest of the app.
 */

function isValidTimeZone(timeZone: string): boolean {
  try {
    return (
      Intl.DateTimeFormat("en", { timeZone }).resolvedOptions().timeZone !== ""
    );
  } catch {
    return false;
  }
}

/** "Tue, 3 Dec, 4:30 PM" in the UI language, optionally in a given zone. */
export function formatDateTime(
  value: string | Date,
  locale: string,
  timeZone?: string,
): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    ...(timeZone && isValidTimeZone(timeZone) ? { timeZone } : {}),
  }).format(new Date(value));
}

/** "3 Dec 2026" in the UI language. */
export function formatDate(value: string | Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
    new Date(value),
  );
}

/** "Arabia Standard Time (Asia/Riyadh)", localized; the id when unknown. */
export function timeZoneLabel(
  timeZone: string,
  locale: string,
  at: Date = new Date(),
): string {
  if (!isValidTimeZone(timeZone)) return timeZone;
  const name = new Intl.DateTimeFormat(locale, {
    timeZone,
    timeZoneName: "long",
  })
    .formatToParts(at)
    .find((part) => part.type === "timeZoneName")?.value;
  return name ? `${name} (${timeZone})` : timeZone;
}

interface WallTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function wallTimeIn(ts: number, timeZone: string): WallTime {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(new Date(ts));
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
  };
}

const pad = (n: number, length = 2) => String(n).padStart(length, "0");

/** The value a `datetime-local` input shows for this instant in the zone. */
export function toZonedInputValue(value: string | Date, timeZone: string) {
  const w = wallTimeIn(new Date(value).getTime(), timeZone);
  return `${pad(w.year, 4)}-${pad(w.month)}-${pad(w.day)}T${pad(w.hour)}:${pad(w.minute)}`;
}

const INPUT_VALUE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/**
 * Reads a `datetime-local` value as wall-clock time in `timeZone` and returns
 * the matching ISO instant (UTC). Null when the value is empty or invalid.
 */
export function fromZonedInputValue(
  value: string,
  timeZone: string,
): string | null {
  const match = INPUT_VALUE.exec(value);
  if (!match || !isValidTimeZone(timeZone)) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  const asUtc = Date.UTC(year, month - 1, day, hour, minute);
  const offsetAt = (ts: number) => {
    const w = wallTimeIn(ts, timeZone);
    return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute) - ts;
  };
  // Two passes settle zones whose offset changes (DST) near the instant.
  let ts = asUtc - offsetAt(asUtc);
  ts = asUtc - offsetAt(ts);
  const date = new Date(ts);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function parseDay(value: string, addDays: number): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return undefined;
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]) + addDays,
  );
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/**
 * Turns the two `YYYY-MM-DD` filter inputs into the API's `from` (inclusive)
 * and `to` (exclusive) instants in the browser's time zone, so picking the
 * same day twice shows that whole day.
 */
export function dayRangeToIso(
  from: string,
  to: string,
): { from?: string; to?: string } {
  const result: { from?: string; to?: string } = {};
  const start = parseDay(from, 0);
  const end = parseDay(to, 1);
  if (start) result.from = start;
  if (end) result.to = end;
  return result;
}

/**
 * Wraps visitor-written text in Unicode isolates so Arabic inside an English
 * sentence (or the reverse) cannot reorder the punctuation around it.
 */
export function isolate(text: string): string {
  return `⁨${text}⁩`;
}
