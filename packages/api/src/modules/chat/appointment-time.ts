/**
 * Does the visitor's own message confirm the model's ISO appointment time?
 * (issue #201). Fail-safe rule: the ISO time is kept ONLY when it can be
 * positively confirmed against what the visitor wrote. Unknown never means
 * accept.
 *
 * 1. The message is normalised: Arabic-Indic / Eastern-Arabic digits to
 *    Latin, tashkeel and tatweel stripped (صباحًا = صباحا), alef forms, ى and
 *    ة unified, lowercased.
 * 2. Every time expression the parser models is read and consumed:
 *    - clock times with am/pm, English or Arabic ("5pm", "9:30 a.m.",
 *      "5:30 م", "٥:٣٠ صباحًا"): exact hour and minute;
 *    - 24-hour clock times ("17:30", "00:30" exact; "5:30" either half-day)
 *      and bare hours after "at" / "الساعة" or before "o'clock" (either
 *      half-day);
 *    - relative days: today / tonight / اليوم / الليلة, tomorrow / بكرة /
 *      غدا, day after tomorrow / بعد بكرة / بعد غد;
 *    - period words: morning / صباحا / الصبح / الفجر, noon / الظهر,
 *      afternoon / العصر, evening / مساء, night / الليل.
 * 3. If anything time-like is left over that the parser does not model
 *    (prayer times such as المغرب / العشاء / maghrib, weekdays, months,
 *    "next week", hours or minutes from now, a stray am/pm or "الساعة", any
 *    digits with ":"), the time is NOT confirmed.
 * 4. Otherwise it is confirmed when the visitor named no time at all, or
 *    when every parsed expression agrees with the ISO's local day and time
 *    in the workspace zone. Two disagreeing expressions ("tomorrow won't
 *    work, today at 5") cannot both agree, so the time is dropped.
 */

/** Wall-clock date (as a UTC day number) and hour/minute of `at` in `timeZone`. */
export function localParts(at: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(at);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? "0");
  return {
    day: Date.UTC(get("year"), get("month") - 1, get("day")) / 86_400_000,
    hour: get("hour") % 24,
    minute: get("minute"),
  };
}

/** Step 1: digits, diacritics and letter variants; punctuation is kept. */
export function normalizeTimeText(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[ً-ْٰـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .toLowerCase();
}

// An Arabic word may carry a joined prefix: و / ب / ف / ال / بال / وال.
const AR = (words: string) =>
  `(?<!\\p{L})(?:و|ف|ب)?(?:ال)?(?:${words})(?!\\p{L})`;
const EN = (words: string) => `\\b(?:${words})\\b`;

const MERIDIEM_AM = "a\\.?\\s?m\\.?|ص|صباحا|صباح";
const MERIDIEM_PM = "p\\.?\\s?m\\.?|م|مساء|مساءا";
const CLOCK_LEAD = `(?:(?:${EN("at")}|${AR("ساعه")})\\s*)?`;

type Window = [from: number, to: number]; // local hours, [from, to)

const PERIODS: Array<{ re: RegExp; hours: Window[] }> = [
  {
    re: new RegExp(`${EN("morning")}|${AR("صباحا|صباح|صبح|فجر")}`, "giu"),
    hours: [[4, 12]],
  },
  {
    re: new RegExp(`${EN("noon|midday")}|${AR("ظهرا|ظهر")}`, "giu"),
    hours: [[11, 15]],
  },
  {
    re: new RegExp(`${EN("afternoon")}|${AR("عصرا|عصر")}`, "giu"),
    hours: [[12, 18]],
  },
  {
    re: new RegExp(`${EN("evening")}|${AR("مساءا|مساء")}`, "giu"),
    hours: [[15, 24]],
  },
  {
    re: new RegExp(`${EN("night")}|${AR("ليلا|ليل")}`, "giu"),
    hours: [
      [18, 24],
      [0, 4],
    ],
  },
];

// Longest phrases first, so "day after tomorrow" is not also "tomorrow".
const RELATIVE_DAYS: Array<{ re: RegExp; day: number; night?: boolean }> = [
  {
    re: new RegExp(
      `${EN("day after tomorrow")}|(?<!\\p{L})بعد\\s+(?:بكره|بكرا|غد|الغد)(?!\\p{L})`,
      "giu",
    ),
    day: 2,
  },
  {
    re: new RegExp(`${EN("tomorrow")}|${AR("بكره|بكرا|باكر|غدا")}`, "giu"),
    day: 1,
  },
  {
    re: new RegExp(`${EN("tonight")}|${AR("ليله")}`, "giu"),
    day: 0,
    night: true,
  },
  { re: new RegExp(`${EN("today")}|${AR("يوم")}`, "giu"), day: 0 },
];

// Step 3: time-like text the parser does not model.
const UNMODELLED = new RegExp(
  [
    "\\d\\s*:\\s*\\d",
    "\\d\\s*(?:a\\.?\\s?m|p\\.?\\s?m)\\b",
    EN(
      "pm|a\\.m|p\\.m|o'?clock|midnight|hours?|minutes?|mins?|week|weekend|month",
    ),
    EN("monday|tuesday|wednesday|thursday|friday|saturday|sunday"),
    EN(
      "january|february|march|april|june|july|august|september|october|november|december",
    ),
    // "May I ..." is not a month; "5 may" / "may 5" is.
    "\\bmay\\s*\\d|\\d\\s*may\\b",
    EN(
      "maghrib|isha|asr|fajr|dhuhr|zuhr|prayer|sunset|sunrise|later|soon|next|after|before",
    ),
    AR(
      "ساعه|ساعتين|ساعات|دقيقه|دقايق|دقائق|مغرب|عشاء|عشا|صلاه|اسبوع|شهر|احد|اثنين|ثلاثاء|اربعاء|خميس|جمعه|سبت|بعد|قبل|الحين|بعدين",
    ),
  ].join("|"),
  "iu",
);

interface Parsed {
  days: number[];
  /** Each entry: the local times (hour*60+minute) one expression allows. */
  clocks: number[][];
  periods: Window[][];
}

function parseTimeExpressions(message: string): {
  parsed: Parsed;
  rest: string;
} {
  let text = ` ${normalizeTimeText(message)} `;
  const parsed: Parsed = { days: [], clocks: [], periods: [] };
  const consume = (re: RegExp, on: (m: RegExpExecArray) => void) => {
    text = text.replace(re, (...args) => {
      on(args as unknown as RegExpExecArray);
      return " ";
    });
  };

  // Clock time with am/pm: exact.
  consume(
    new RegExp(
      `${CLOCK_LEAD}(?<![\\d:])(\\d{1,2})(?::([0-5]\\d))?\\s*(?:(${MERIDIEM_AM})|(${MERIDIEM_PM}))(?![\\p{L}])`,
      "giu",
    ),
    (m) => {
      const h = Number(m[1]);
      // "17pm" allows no time at all, so it never confirms.
      if (h < 1 || h > 12) return void parsed.clocks.push([]);
      const hour = (h % 12) + (m[4] ? 12 : 0);
      parsed.clocks.push([hour * 60 + Number(m[2] ?? 0)]);
    },
  );
  // 24-hour clock time.
  consume(
    new RegExp(
      `${CLOCK_LEAD}(?<![\\d:])([01]?\\d|2[0-3]):([0-5]\\d)(?![\\d:])`,
      "giu",
    ),
    (m) => {
      const h = Number(m[1]);
      const minute = Number(m[2]);
      const hours = h >= 1 && h < 12 ? [h, h + 12] : [h];
      parsed.clocks.push(hours.map((x) => x * 60 + minute));
    },
  );
  // Bare hour after "at" / "الساعة", or before "o'clock".
  consume(
    new RegExp(
      `(?:${EN("at")}|${AR("ساعه")})\\s*(?<![\\d:])(\\d{1,2})(?![\\d:])|(?<![\\d:])(\\d{1,2})\\s*o'?clock\\b`,
      "giu",
    ),
    (m) => {
      const h = Number(m[1] ?? m[2]);
      if (h > 23) return void parsed.clocks.push([]);
      const hours = h >= 1 && h < 12 ? [h, h + 12] : [h];
      parsed.clocks.push(hours.map((x) => x * 60));
    },
  );
  for (const { re, day, night } of RELATIVE_DAYS) {
    consume(re, () => {
      parsed.days.push(day);
      if (night) parsed.periods.push(PERIODS[4]!.hours);
    });
  }
  for (const { re, hours } of PERIODS) {
    consume(re, () => parsed.periods.push(hours));
  }
  return { parsed, rest: text };
}

/** Steps 1-4: true only when the visitor's words positively confirm `at`. */
export function isoConfirmedByVisitor(
  at: Date,
  message: string,
  now: Date,
  timeZone: string,
): boolean {
  const { parsed, rest } = parseTimeExpressions(message);
  if (UNMODELLED.test(rest)) return false;
  const iso = localParts(at, timeZone);
  const dayOffset = iso.day - localParts(now, timeZone).day;
  const minuteOfDay = iso.hour * 60 + iso.minute;
  return (
    parsed.days.every((day) => day === dayOffset) &&
    parsed.clocks.every((allowed) => allowed.includes(minuteOfDay)) &&
    parsed.periods.every((windows) =>
      windows.some(([from, to]) => iso.hour >= from && iso.hour < to),
    )
  );
}
