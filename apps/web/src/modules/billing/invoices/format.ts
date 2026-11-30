/**
 * Invoice display helpers. Times show in Asia/Riyadh (the stored value is
 * UTC); every formatter names its time zone so the server render and the
 * browser agree (no hydration mismatch).
 */
const RIYADH = "Asia/Riyadh";

const parts = (iso: string, options: Intl.DateTimeFormatOptions) => {
  const values: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat("en-US", {
    timeZone: RIYADH,
    hourCycle: "h23",
    ...options,
  }).formatToParts(new Date(iso))) {
    values[part.type] = part.value;
  }
  return values;
};

/** Riyadh calendar date as YYYY-MM-DD. */
export const riyadhDate = (iso: string) => {
  const p = parts(iso, { year: "numeric", month: "2-digit", day: "2-digit" });
  return `${p.year}-${p.month}-${p.day}`;
};

/** Riyadh wall-clock time as HH:mm:ss. */
export const riyadhTime = (iso: string) => {
  const p = parts(iso, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  return `${p.hour}:${p.minute}:${p.second}`;
};

/** Halalas as a 2-decimal amount, digits in Latin script (LTR-safe). */
export const formatSar = (halalas: number) => {
  const sign = halalas < 0 ? "-" : "";
  const abs = Math.abs(halalas);
  const riyals = Math.floor(abs / 100).toLocaleString("en-US");
  return `${sign}${riyals}.${String(abs % 100).padStart(2, "0")}`;
};

/** VAT rate in basis points as a percentage label, e.g. 1500 -> "15%". */
export const formatRate = (basisPoints: number) =>
  `${Number((basisPoints / 100).toFixed(2))}%`;
