// Timezone utilities — safe for both client and server (no directives).
const RIYADH = "Asia/Riyadh";

/** Day bucket key (YYYY-MM-DD) in Asia/Riyadh — correct timezone boundaries for reporting. */
export function riyadhDayKey(d: string | Date): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return new Intl.DateTimeFormat("en-CA", { timeZone: RIYADH, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export const RIYADH_TZ = RIYADH;
