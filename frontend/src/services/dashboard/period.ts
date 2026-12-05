// The time range picked in the dashboard's global time picker. Shared by the
// browser (picker) and the server (which sends it to IOsense as query times).
// A period is two instants (epoch ms); calendar maths is done in site time
// (Asia/Kolkata, which has no daylight saving, so a fixed offset is exact).

import { SITE_UTC_OFFSET_MS } from "./config";

export const MINUTE_MS = 60_000;
export const DAY_MS = 86_400_000;
/** Longest range the picker allows. Covers "Previous 12 Months" and a leap year. */
export const MAX_PERIOD_DAYS = 400;

export type PeriodPreset =
  | "custom"
  | "today"
  | "yesterday"
  | "currentWeek"
  | "previousWeek"
  | "previous7Days"
  | "currentMonth"
  | "previousMonth"
  | "previous3Months"
  | "previous12Months"
  | "currentYear"
  | "previousYear";

/** The options of the picker, in the order they are listed. */
export const PERIOD_PRESETS: { id: PeriodPreset; label: string }[] = [
  { id: "custom", label: "Custom" },
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "currentWeek", label: "Current Week" },
  { id: "previousWeek", label: "Previous Week" },
  { id: "previous7Days", label: "Previous 7 Days" },
  { id: "currentMonth", label: "Current Month" },
  { id: "previousMonth", label: "Previous Month" },
  { id: "previous3Months", label: "Previous 3 Months" },
  { id: "previous12Months", label: "Previous 12 Months" },
  { id: "currentYear", label: "Current Year" },
  { id: "previousYear", label: "Previous Year" },
];

export const DEFAULT_PRESET: Exclude<PeriodPreset, "custom"> = "currentMonth";

export const presetLabel = (preset: PeriodPreset): string =>
  PERIOD_PRESETS.find((p) => p.id === preset)?.label ?? "Custom";

export interface Period {
  /** Start of the range, epoch ms. */
  startTime: number;
  /** End of the range, epoch ms. */
  endTime: number;
}

export interface SiteParts {
  year: number;
  /** 0 = January. */
  month: number;
  day: number;
  hour: number;
  minute: number;
  /** 0 = Sunday. */
  weekday: number;
}

/** The calendar date and clock time at the site for an instant. */
export function siteParts(epochMs: number): SiteParts {
  const d = new Date(epochMs + SITE_UTC_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth(),
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    weekday: d.getUTCDay(),
  };
}

/** The instant of a site date and time. Out-of-range months and days roll over. */
export function siteTime(year: number, month: number, day: number, hour = 0, minute = 0): number {
  return Date.UTC(year, month, day, hour, minute) - SITE_UTC_OFFSET_MS;
}

/** Site midnight at the start of the day that holds the instant. */
export function startOfSiteDay(epochMs: number): number {
  const { year, month, day } = siteParts(epochMs);
  return siteTime(year, month, day);
}

/**
 * The range a preset stands for right now.
 * Ranges that are still running end at `now`; finished ones end one
 * millisecond before the next midnight (shown as 23:59).
 */
export function presetPeriod(preset: Exclude<PeriodPreset, "custom">, now: number): Period {
  const { year, month, weekday } = siteParts(now);
  const today = startOfSiteDay(now);
  // Weeks run Monday to Sunday.
  const monday = today - ((weekday + 6) % 7) * DAY_MS;
  const thisMonth = siteTime(year, month, 1);
  switch (preset) {
    case "today":
      return { startTime: today, endTime: now };
    case "yesterday":
      return { startTime: today - DAY_MS, endTime: today - 1 };
    case "currentWeek":
      return { startTime: monday, endTime: now };
    case "previousWeek":
      return { startTime: monday - 7 * DAY_MS, endTime: monday - 1 };
    case "previous7Days":
      return { startTime: now - 7 * DAY_MS, endTime: now };
    case "currentMonth":
      return { startTime: thisMonth, endTime: now };
    case "previousMonth":
      return { startTime: siteTime(year, month - 1, 1), endTime: thisMonth - 1 };
    case "previous3Months":
      return { startTime: siteTime(year, month - 3, 1), endTime: thisMonth - 1 };
    case "previous12Months":
      return { startTime: siteTime(year, month - 12, 1), endTime: thisMonth - 1 };
    case "currentYear":
      return { startTime: siteTime(year, 0, 1), endTime: now };
    case "previousYear":
      return { startTime: siteTime(year - 1, 0, 1), endTime: siteTime(year, 0, 1) - 1 };
  }
}

/** True when the period lies inside today (site time) and starts at its midnight. */
export function isToday(period: Period, now: number): boolean {
  const today = startOfSiteDay(now);
  return period.startTime === today && period.endTime <= today + DAY_MS;
}

/** Why a period cannot be used, or null when it is fine. */
export function periodProblem(period: Period, now: number): string | null {
  const { startTime, endTime } = period;
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime)) return "Enter a valid start and end.";
  if (endTime <= startTime) return "The end must be after the start.";
  // A minute of slack for clocks that differ between browser and server.
  if (startTime > now + MINUTE_MS) return "The start is in the future.";
  if (endTime - startTime > MAX_PERIOD_DAYS * DAY_MS) return `Pick a range of ${MAX_PERIOD_DAYS} days or less.`;
  return null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthName = (month: number): string => MONTHS[month];
const two = (n: number) => String(n).padStart(2, "0");

/** "04 Dec 2026" */
export function showDate(epochMs: number): string {
  const { year, month, day } = siteParts(epochMs);
  return `${two(day)} ${MONTHS[month]} ${year}`;
}

/** "01 Dec 2026 - 04 Dec 2026" */
export function describePeriod(period: Period): string {
  return `${showDate(period.startTime)} - ${showDate(period.endTime)}`;
}

/** "04/12/2026", the form used in the picker's date fields. */
export function dateField(epochMs: number): string {
  const { year, month, day } = siteParts(epochMs);
  return `${two(day)}/${two(month + 1)}/${year}`;
}

/** "15:30", the form used in the picker's time fields. */
export function timeField(epochMs: number): string {
  const { hour, minute } = siteParts(epochMs);
  return `${two(hour)}:${two(minute)}`;
}

/** Reads "dd/mm/yyyy" and "hh:mm" (site time) back into an instant; null when either is not valid. */
export function parseFields(date: string, time: string): number | null {
  const d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(date.trim());
  const t = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!d || !t) return null;
  const [day, month, year] = [Number(d[1]), Number(d[2]) - 1, Number(d[3])];
  const [hour, minute] = [Number(t[1]), Number(t[2])];
  if (hour > 23 || minute > 59) return null;
  const instant = siteTime(year, month, day, hour, minute);
  // Reject dates such as 31/02/2026, which would roll over into March.
  const back = siteParts(instant);
  return back.year === year && back.month === month && back.day === day ? instant : null;
}

export interface Comparison {
  period: Period;
  /** Name of the earlier period, shown on the card. */
  label: string;
}

/** The same site date and time one calendar month earlier; the 31st falls back to the month's last day. */
function oneMonthEarlier(epochMs: number): number {
  const { year, month, day } = siteParts(epochMs);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const timeOfDay = epochMs - siteTime(year, month, day);
  return siteTime(year, month - 1, Math.min(day, lastDay)) + timeOfDay;
}

/** The same site date and time one calendar year earlier; 29 Feb falls back to 28 Feb. */
function oneYearEarlier(epochMs: number): number {
  const { year, month, day } = siteParts(epochMs);
  const lastDay = new Date(Date.UTC(year - 1, month + 1, 0)).getUTCDate();
  const timeOfDay = epochMs - siteTime(year, month, day);
  return siteTime(year - 1, month, Math.min(day, lastDay)) + timeOfDay;
}

/** How many whole calendar months the period covers exactly; 0 when it is not made of whole months. */
function wholeMonths(period: Period): number {
  const start = siteParts(period.startTime);
  if (period.startTime !== siteTime(start.year, start.month, 1)) return 0;
  // A whole month ends on its last millisecond; the picker's fields give its last minute (23:59).
  const next = siteParts(period.endTime + MINUTE_MS);
  const nextMonthStart = siteTime(next.year, next.month, 1);
  if (period.endTime >= nextMonthStart || nextMonthStart - period.endTime > MINUTE_MS) return 0;
  return (next.year - start.year) * 12 + (next.month - start.month);
}

/**
 * The earlier period a picked period is compared with: always the equivalent
 * stretch of time, so both cover the same kind of days.
 *  - whole calendar months (Previous Month, Previous 3/12 Months, Previous Year):
 *    the same number of whole months just before (Nov → Oct, 2025 → 2024);
 *  - up to a month long (Today … Current Month): the same number of days from
 *    the same date one month earlier (1–4 Dec → 1–4 Nov);
 *  - from 1 January within one year (Current Year): the same dates one year earlier;
 *  - anything else: the period of the same length that ends where this one starts.
 */
export function comparisonPeriod(period: Period): Comparison {
  const months = wholeMonths(period);
  if (months > 0) {
    const { year, month } = siteParts(period.startTime);
    return {
      period: { startTime: siteTime(year, month - months, 1), endTime: period.startTime - 1 },
      label: months === 1 ? "Last Month" : months === 12 ? "Previous 12 Months" : `Previous ${months} Months`,
    };
  }
  const length = period.endTime - period.startTime;
  if (length <= 31 * DAY_MS) {
    // Same start date a month earlier and the same length, so both cover the
    // same number of days; never running into the picked period itself.
    const startTime = oneMonthEarlier(period.startTime);
    return {
      period: { startTime, endTime: Math.min(startTime + length, period.startTime - 1) },
      label: "Last Month",
    };
  }
  const start = siteParts(period.startTime);
  if (period.startTime === siteTime(start.year, 0, 1) && siteParts(period.endTime).year === start.year) {
    return {
      period: { startTime: oneYearEarlier(period.startTime), endTime: oneYearEarlier(period.endTime) },
      label: "Last Year",
    };
  }
  return {
    period: { startTime: period.startTime - length - 1, endTime: period.startTime - 1 },
    label: "Previous Period",
  };
}
