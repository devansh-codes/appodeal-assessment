/**
 * Calendar helpers for resolving relative deadlines ("tomorrow", "by Friday").
 *
 * All dates are plain calendar dates (`YYYY-MM-DD`) in the user's own time
 * zone. The arithmetic is done in UTC on date-only values, so DST transitions
 * can't shift a day.
 */

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a well-formed `YYYY-MM-DD` string that names a real calendar date. */
export function isValidIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** True if `timeZone` is an IANA zone this runtime recognises. */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** The calendar date it is right now at `instant` in `timeZone`, as `YYYY-MM-DD`. */
export function todayInTimeZone(instant: Date, timeZone: string): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

function toUtcDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(isoDate: string, days: number): string {
  const dt = toUtcDate(isoDate);
  dt.setUTCDate(dt.getUTCDate() + days);
  return fromUtcDate(dt);
}

export function weekdayOf(isoDate: string): (typeof WEEKDAYS)[number] {
  return WEEKDAYS[toUtcDate(isoDate).getUTCDay()];
}

/** Whole days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtcDate(to).getTime() - toUtcDate(from).getTime()) / 86_400_000);
}

/**
 * A lookup table of the next `days` dates, which goes into the prompt.
 * Example line: `Fri 2026-12-25 (this Friday)`.
 *
 * Handing the model a precomputed calendar turns error-prone date arithmetic
 * into a lookup, which is far more reliable.
 */
export function buildCalendar(today: string, days = 14): string {
  const lines: string[] = [];
  for (let i = 0; i <= days; i++) {
    const date = addDays(today, i);
    const weekday = weekdayOf(date);
    let label = "";
    if (i === 0) label = " (today)";
    else if (i === 1) label = " (tomorrow)";
    else if (i < 7) label = ` (this ${weekday})`;
    else if (i < 14) label = ` (next ${weekday})`;
    lines.push(`${weekday.slice(0, 3)} ${date}${label}`);
  }
  return lines.join("\n");
}
