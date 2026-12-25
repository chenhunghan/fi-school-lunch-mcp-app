/** Days and times in Finland. A day is a text such as "2026-12-26", so that it can't turn into another one somewhere else. */
import { Tell } from "./tell.ts";

const DAY = 86_400_000;
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
const FORMAT = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Helsinki", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

export type Day = string;
export interface Days {
  from: Day;
  to: Day;
}
export const MOST_DAYS = 14;
/** Menus further away than this aren't published anywhere, and a question for them would be a mistake */
const FAR = 366;
/** From this hour on, the next school lunch is another day's */
const LUNCH_IS_OVER = "14:00";

const partsOf = (at: number): Record<string, string> => Object.fromEntries(FORMAT.formatToParts(at).map(({ type, value }) => [type, value]));

export function dateOf(at: number): Day {
  const p = partsOf(at);
  return `${p["year"]}-${p["month"]}-${p["day"]}`;
}
/** "15:04" */
export function clock(at: number): string {
  const p = partsOf(at);
  return `${p["hour"]}:${p["minute"]}`;
}

/** Days are counted without a place: every one of them has 24 hours here */
const utc = (day: Day): number => Date.parse(`${day}T00:00:00Z`);
const dayAt = (ms: number): Day => new Date(ms).toISOString().slice(0, 10);
export const isDay = (text: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(utc(text)) && dayAt(utc(text)) === text;
export const addDays = (day: Day, n: number): Day => dayAt(utc(day) + n * DAY);
const daysBetween = (from: Day, to: Day): number => Math.round((utc(to) - utc(from)) / DAY);
/** Monday is 0 */
export const weekday = (day: Day): number => (new Date(utc(day)).getUTCDay() + 6) % 7;
export const isWeekend = (day: Day): boolean => weekday(day) > 4;
export const mondayOf = (day: Day): Day => addDays(day, -weekday(day));
/** This week and the next one */
export const twoWeeks = (today: Day): Days => ({ from: mondayOf(today), to: addDays(mondayOf(today), 13) });
export const eachDay = ({ from, to }: Days): Day[] => Array.from({ length: Math.max(0, daysBetween(from, to) + 1) }, (_, i) => addDays(from, i));

const split = (day: Day) => ({ name: WEEKDAYS[weekday(day)]!, n: Number(day.slice(8)), month: MONTHS[Number(day.slice(5, 7)) - 1]!, year: day.slice(0, 4) });
/** "Sat 26 December" */
export function sayDay(day: Day): string {
  const { name, n, month } = split(day);
  return `${name.slice(0, 3)} ${n} ${month}`;
}
/** "Saturday 26 December" */
export function sayLongDay(day: Day): string {
  const { name, n, month } = split(day);
  return `${name} ${n} ${month}`;
}
export const withYear = (day: Day): string => `${sayLongDay(day)} ${day.slice(0, 4)}`;

/** Days in their order, a row of them by its ends: "Mon 4 – Wed 6 January". A weekend between two school days doesn't end a row. */
export function sayDays(days: Day[]): string {
  const rows: Days[] = [];
  for (const day of days) {
    const last = rows.at(-1);
    if (last && (addDays(last.to, 1) === day || (weekday(last.to) === 4 && addDays(last.to, 3) === day))) last.to = day;
    else rows.push({ from: day, to: day });
  }
  return rows
    .map(({ from, to }) => {
      if (from === to) return sayDay(from);
      const start = split(from).month === split(to).month ? sayDay(from).split(" ").slice(0, 2).join(" ") : sayDay(from);
      return `${start} – ${sayDay(to)}`;
    })
    .join(", ");
}

export const WORDS = ["next", "today", "tomorrow", "this_week", "next_week"] as const;
export interface Asked {
  when?: (typeof WORDS)[number] | "" | null | undefined;
  from?: string | null | undefined;
  to?: string | null | undefined;
}
export interface AskedDays extends Days {
  /** The next school lunch: when there's none on this day, the first one after it */
  next?: boolean;
  /** It's the weekend, so "this week" was taken for the coming one */
  moved?: boolean;
}

/** The days that were asked for, worked out here: assistants often don't know today's date. */
export function daysAsked({ when, from, to }: Asked, now: number): AskedDays {
  const today = dateOf(now);
  const no = (why: string): Tell => new Tell(`${why} Today is ${withYear(today)}.`);
  if (from || to) {
    for (const day of [from, to]) if (day && !isDay(day)) throw no(`"${day.slice(0, 20)}" isn't a day. Give it as year-month-day, such as ${addDays(today, 1)}.`);
    const first = from || today;
    const last = to || first;
    if (last < first) throw no("That time ends before it starts.");
    if (daysBetween(first, last) >= MOST_DAYS) throw no(`Ask for at most ${MOST_DAYS} days at a time.`);
    if ([first, last].some((day) => Math.abs(daysBetween(today, day)) > FAR)) throw no("That's too far away.");
    return { from: first, to: last };
  }
  const one = (day: Day): Days => ({ from: day, to: day });
  // On Saturday and Sunday the week that a parent thinks of is the coming one
  const monday = isWeekend(today) ? addDays(mondayOf(today), 7) : mondayOf(today);
  switch (when || "next") {
    case "today":
      return one(today);
    case "tomorrow":
      return one(addDays(today, 1));
    case "this_week":
      return { from: monday, to: addDays(monday, 6), ...(isWeekend(today) && { moved: true }) };
    case "next_week":
      return { from: addDays(mondayOf(today), 7), to: addDays(mondayOf(today), 13), ...(isWeekend(today) && { moved: true }) };
    default: {
      let day = clock(now) < LUNCH_IS_OVER ? today : addDays(today, 1);
      while (isWeekend(day)) day = addDays(day, 1);
      return { ...one(day), next: true };
    }
  }
}
