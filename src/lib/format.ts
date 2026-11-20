"use client";
// Formatting helpers — Arabic-first, Asia/Riyadh, SAR.

const RIYADH = "Asia/Riyadh";

/** Intl locale tag for NUMBER formatting (Latin digits in Arabic — pinned standard). */
export function numberLocale(lang: string): string {
  return lang === "ar" ? "ar-SA-u-nu-latn" : "en-US";
}

/** Intl locale tag for DATE/TIME formatting (EN uses en-GB day-first convention). */
export function dateLocale(lang: string): string {
  return lang === "ar" ? "ar-SA-u-nu-latn" : "en-GB";
}

/** Intl locale tag for FULL dates — Gregorian calendar PINNED: a bare ar-SA
 *  tag resolves to islamic-umalqura and renders Hijri (ISSUE-119: the billing
 *  renewal date shipped Hijri this way before the helper existed). */
export function gregorianLocale(lang: string): string {
  return lang === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB";
}

// NOTE: full-DATE formatters below deliberately use gregorianLocale() — NOT
// dateLocale() — because ar-SA's default calendar is islamic-umalqura (a bare
// ar-SA tag renders Hijri dates). dateLocale() is only for calendar-agnostic
// formatting (time-of-day) and EN day-first dates.

export function fmtNumber(n: number, lang: string): string {
  return new Intl.NumberFormat(numberLocale(lang)).format(n);
}

export function fmtSAR(n: number, lang: string): string {
  const v = new Intl.NumberFormat(numberLocale(lang), { maximumFractionDigits: n % 1 === 0 ? 0 : 2 }).format(n);
  return lang === "ar" ? `${v} ر.س` : `SAR ${v}`;
}

export function fmtCost(n: number, lang: string): string {
  return new Intl.NumberFormat(numberLocale(lang), { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n);
}

export function fmtDate(d: string | Date, lang: string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return new Intl.DateTimeFormat(gregorianLocale(lang), {
    timeZone: RIYADH,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function fmtDateTime(d: string | Date, lang: string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return new Intl.DateTimeFormat(gregorianLocale(lang), {
    timeZone: RIYADH,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/** Formats a raw "HH:mm" (or "HH:mm:ss") preferred-time string safely (it is not a full date). */
export function fmtPreferredTime(time: string, lang: string): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(time.trim());
  if (!m) return time;
  const d = new Date(2000, 0, 1, Number(m[1]), Number(m[2]));
  return new Intl.DateTimeFormat(dateLocale(lang), {
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function fmtRelative(d: string | Date, lang: string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  const diff = Date.now() - date.getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return lang === "ar" ? "الآن" : "now";
  if (min < 60) return lang === "ar" ? `قبل ${min} د` : `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return lang === "ar" ? `قبل ${hr} س` : `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day === 1) return lang === "ar" ? "أمس" : "yesterday";
  // Arabic dual form: "قبل 2 أيام" is ungrammatical — "قبل يومين" is correct.
  if (day === 2) return lang === "ar" ? "قبل يومين" : "2d ago";
  if (day < 7) return lang === "ar" ? `قبل ${day} أيام` : `${day}d ago`;
  return fmtDate(date, lang);
}

export { riyadhDayKey } from "./tz";

export function fmtDayLabel(dayKey: string, lang: string): string {
  const d = new Date(`${dayKey}T12:00:00+03:00`);
  return new Intl.DateTimeFormat(gregorianLocale(lang), { day: "numeric", month: "short" }).format(d);
}

export function percent(n: number): string {
  return `${Math.round(n * 100)}%`;
}

/** Compact duration for KPI readouts (ISSUE-123 FRT): Latin digits in Arabic
 *  (pinned standard) — "42 ث" / "3 د 12 ث" / "2 س 05 د"; EN "42s"/"3m 12s"/"2h 05m". */
export function fmtDuration(totalSeconds: number, lang: string): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (lang === "ar") {
    if (h > 0) return `${fmtNumber(h, lang)} س ${fmtNumber(m, lang)} د`;
    if (m > 0) return `${fmtNumber(m, lang)} د ${fmtNumber(sec, lang)} ث`;
    return `${fmtNumber(sec, lang)} ث`;
  }
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, "0")}s`;
  return `${sec}s`;
}

/** Text direction for a chat bubble based on content. */
export function textDirection(text: string): "rtl" | "ltr" {
  const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  return arabic >= latin ? "rtl" : "ltr";
}
