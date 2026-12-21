/**
 * Due dates are calendar dates (YYYY-MM-DD) in the user's local calendar.
 * These helpers never go through UTC, so a date can't shift by a day near
 * midnight.
 */

const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar date of a Date object as YYYY-MM-DD. */
export function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Parses YYYY-MM-DD as local midnight. */
export function fromIsoDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function todayIso(now: Date = new Date()): string {
  return toIsoDate(now);
}

export function addDaysIso(iso: string, days: number): string {
  const date = fromIsoDate(iso);
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
}

export function daysUntil(iso: string, today: string): number {
  return Math.round((fromIsoDate(iso).getTime() - fromIsoDate(today).getTime()) / 86_400_000);
}

/** The device's IANA time zone, sent to the extraction API. */
export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export type DueTone = "overdue" | "soon" | "normal";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Dec 25", or "Jan 5, 2028" when not in the current year. Locale-independent, so it is deterministic. */
export function formatShortDate(iso: string, today: string): string {
  const date = fromIsoDate(iso);
  const base = `${MONTHS[date.getMonth()]} ${date.getDate()}`;
  return date.getFullYear() === fromIsoDate(today).getFullYear() ? base : `${base}, ${date.getFullYear()}`;
}

const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "Sunday, December 20". */
export function formatLongDate(iso: string): string {
  const date = fromIsoDate(iso);
  return `${WEEKDAYS[date.getDay()]}, ${MONTHS_LONG[date.getMonth()]} ${date.getDate()}`;
}

/** "Mon, Dec 21", or "Mon, Dec 21, 2027" when not in the current year. */
export function formatWeekdayDate(iso: string, today: string): string {
  return `${WEEKDAYS[fromIsoDate(iso).getDay()].slice(0, 3)}, ${formatShortDate(iso, today)}`;
}

/** Human label and visual tone for a due date relative to today. */
export function describeDueDate(iso: string, today: string): { label: string; tone: DueTone } {
  const diff = daysUntil(iso, today);
  if (diff < -1) return { label: `Overdue · ${formatShortDate(iso, today)}`, tone: "overdue" };
  if (diff === -1) return { label: "Yesterday", tone: "overdue" };
  if (diff === 0) return { label: "Today", tone: "soon" };
  if (diff === 1) return { label: "Tomorrow", tone: "soon" };
  if (diff < 7) return { label: WEEKDAYS[fromIsoDate(iso).getDay()], tone: "normal" };
  return { label: formatShortDate(iso, today), tone: "normal" };
}
