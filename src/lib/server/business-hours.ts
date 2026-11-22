// ISSUE-127 C2 — business-hours engine helpers (pure, no "server-only" import:
// the PATCH route, the chat engine and the test suite all consume this module;
// the settings tab only imports the shapes from lib/types).
import { z } from "zod";
import type { BusinessHoursConfig, BusinessHoursDayKey, BusinessHoursWindow } from "@/lib/types";

/** Store/product caps mirrored by the settings editor and the PATCH schema. */
export const MAX_WINDOWS_PER_DAY = 3;
export const MAX_AWAY_MESSAGE_LENGTH = 300;

/** Product default timezone (Organization.timezone default — Saudi market). */
export const DEFAULT_TZ = "Asia/Riyadh";

/** HH:MM, 24h, 00:00–23:59 — the only wire/storage format for window bounds. */
const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

const windowSchema = z.strictObject({
  open: z.string().regex(HHMM_RE),
  close: z.string().regex(HHMM_RE),
});

/** Day keys "0".."6" (Saudi week: 0 = Sunday) — unknown keys are rejected. */
const daysSchema = z.strictObject({
  "0": z.array(windowSchema).max(MAX_WINDOWS_PER_DAY).optional(),
  "1": z.array(windowSchema).max(MAX_WINDOWS_PER_DAY).optional(),
  "2": z.array(windowSchema).max(MAX_WINDOWS_PER_DAY).optional(),
  "3": z.array(windowSchema).max(MAX_WINDOWS_PER_DAY).optional(),
  "4": z.array(windowSchema).max(MAX_WINDOWS_PER_DAY).optional(),
  "5": z.array(windowSchema).max(MAX_WINDOWS_PER_DAY).optional(),
  "6": z.array(windowSchema).max(MAX_WINDOWS_PER_DAY).optional(),
});

/** PATCH-body schema for Agent.businessHours (strict shape — ISSUE-127 C2). */
export const businessHoursSchema = z.strictObject({
  enabled: z.boolean(),
  awayMessage: z.string().max(MAX_AWAY_MESSAGE_LENGTH).optional(),
  days: daysSchema,
});

/**
 * Safe parse of the stored Agent.businessHours JSON.
 * Returns null for "{}" (schema default = always-on), malformed JSON or any
 * shape drift — the engine treats null as NOT gated (fail-open): a corrupted
 * config must never brick the agent's replies.
 */
export function parseBusinessHours(raw: string | null | undefined): BusinessHoursConfig | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = businessHoursSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** "09:30" → 570; null for anything off the HH:MM format. */
function minutesOf(hhmm: string): number | null {
  const m = HHMM_RE.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const DAY_KEYS = ["0", "1", "2", "3", "4", "5", "6"] as const satisfies readonly BusinessHoursDayKey[];

/** Local weekday (0 = Sunday per the Saudi week) + minutes since local midnight. */
export function localDayMinutes(now: Date, timezone: string): { weekday: number; minutes: number } {
  let parts: Intl.DateTimeFormatPart[];
  try {
    // hourCycle h23 (not hour12:false) — some ICU builds render midnight as "24".
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
  } catch {
    // Unknown tz string (free-form org data must never brick every turn).
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone: DEFAULT_TZ,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
  }
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  const weekday = WEEKDAYS.indexOf(get("weekday") as (typeof WEEKDAYS)[number]);
  const minutes = Number(get("hour")) * 60 + Number(get("minute"));
  return { weekday: weekday >= 0 ? weekday : 0, minutes };
}

/**
 * The gate predicate: is `now` inside any window the schedule opens for this
 * local moment? Handles multi-window days and midnight-spanning windows —
 * `close < open` means the window runs past midnight, so a moment early on
 * day D is covered by the overnight window scheduled on D-1 (and a late
 * moment on D by D's own past-open part). `open === close` is a zero-length
 * (closed) window. A disabled config is always "within hours" (always-on).
 */
export function isWithinBusinessHours(
  config: BusinessHoursConfig,
  now: Date,
  timezone: string,
): boolean {
  if (!config.enabled) return true;
  const { weekday, minutes } = localDayMinutes(now, timezone);
  const windowsOf = (day: number): BusinessHoursWindow[] => config.days[DAY_KEYS[day]] ?? [];

  // Windows scheduled for TODAY (their post-open part, incl. overnight start).
  for (const w of windowsOf(weekday)) {
    const open = minutesOf(w.open);
    const close = minutesOf(w.close);
    if (open === null || close === null) continue; // unparseable bound → skip
    if (open < close ? minutes >= open && minutes < close : open > close && minutes >= open) return true;
  }
  // Overnight windows scheduled for YESTERDAY spill past midnight into today.
  for (const w of windowsOf((weekday + 6) % 7)) {
    const open = minutesOf(w.open);
    const close = minutesOf(w.close);
    if (open !== null && close !== null && open > close && minutes < close) return true;
  }
  return false;
}

/**
 * Fallback auto-responder text when awayMessage is unset — [ar, en]; the chat
 * engine picks by detected conversation language (same localization pattern as
 * its other system strings). Keep in sync with `agents.bhAwayPh` in
 * src/lib/i18n/dicts/agents.ts — the settings tab placeholder shows this text.
 */
export const DEFAULT_AWAY_MESSAGE: readonly [string, string] = [
  "عذرًا، نحن خارج أوقات العمل الآن — اترك رسالتك وسنرد عليك فور عودة الدوام.",
  "We're outside business hours right now — leave your message and we'll reply as soon as we're back.",
];
