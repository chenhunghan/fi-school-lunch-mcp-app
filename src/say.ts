/** What's said of when a kitchen was asked. */
import { clock, dateOf, sayDay, sayLongDay } from "./when.ts";

const DAY = 86_400_000;

export interface SayWhen {
  /** Of a menu, which is never older than 3 hours: "read 10:00" */
  menu: (at: number, now: number) => string;
  /** The line about a school's groups, which are read again after a week at the latest */
  groups: (at: number, now: number) => string | undefined;
  /** Of groups that couldn't be read again, before the reason. They're used for a day longer */
  oldGroups: (at: number) => string;
  /** After a failure that can be about one school only. `after` is a time, "10:02" */
  again: (after: string) => string;
}

/** For whoever is the only one that asks. In a server for everybody each of these would show when somebody else has asked about that school */
export const TIMES: SayWhen = {
  menu: (at, now) => `read ${clock(at)}${dateOf(at) === dateOf(now) ? "" : ` on ${sayLongDay(dateOf(at))}`}`,
  groups: (at, now) => (at < now - DAY ? `Which groups this school has was read on ${sayDay(dateOf(at))}.` : undefined),
  oldGroups: (at) => `This school's groups are from ${sayDay(dateOf(at))}`,
  again: (after) => `It's asked again after ${after}.`,
};
