/** Days in Finland, from the server's own clock: nights, ends of weeks, months and years, week 53, and both changes of the clocks. */
import { expect, test } from "vitest";
import { addDays, type Asked, clock, dateOf, daysAsked, mondayOf, sayDays, sayLongDay, weekday } from "../src/when.ts";

const at = (iso: string) => Date.parse(iso);
/** A Thursday morning */
const THURSDAY = at("2027-01-07T10:00:00+02:00");
const days = (asked: Asked, now = THURSDAY) => {
  const { from, to, next, moved } = daysAsked(asked, now);
  return [from, ...(to === from ? [] : [to]), ...(next ? ["next"] : []), ...(moved ? ["moved"] : [])].join(" ");
};

test("a day is Finland's, also when it's another one in London", () => {
  expect(dateOf(at("2026-12-26T21:59:00Z"))).toBe("2026-12-26");
  expect(dateOf(at("2026-12-26T22:00:00Z"))).toBe("2026-12-27");
  expect(dateOf(at("2027-07-01T21:00:00Z"))).toBe("2027-07-02");
  expect(clock(at("2026-12-26T22:05:00Z"))).toBe("00:05");
});

test("counting days goes over years, 29 February, week 53 and the changes of the clocks", () => {
  expect([addDays("2026-12-31", 1), addDays("2027-03-01", -1), addDays("2028-02-28", 1), addDays("2027-03-27", 2), addDays("2027-10-30", 2)]).toEqual(["2027-01-01", "2027-02-28", "2028-02-29", "2027-03-29", "2027-11-01"]);
  expect(["2026-12-28", "2027-01-01", "2027-01-03", "2027-01-04"].map(mondayOf)).toEqual(["2026-12-28", "2026-12-28", "2026-12-28", "2027-01-04"]);
  expect([weekday("2027-01-04"), weekday("2027-01-03")]).toEqual([0, 6]);
  expect(sayLongDay("2027-01-07")).toBe("Thursday 7 January");
});

test("without a word it's the next school lunch: today until 14:00, then the next weekday", () => {
  expect(days({})).toBe("2027-01-07 next");
  expect(days({ when: "" }, at("2027-01-07T13:59:59+02:00"))).toBe("2027-01-07 next");
  expect(days({ when: null }, at("2027-01-07T14:00:00+02:00"))).toBe("2027-01-08 next");
  expect(days({}, at("2027-01-07T23:30:00+02:00"))).toBe("2027-01-08 next");
  expect(days({}, at("2027-01-08T00:30:00+02:00"))).toBe("2027-01-08 next");
  // Friday afternoon, the weekend, and Sunday night
  for (const now of ["2027-01-08T14:00:00+02:00", "2027-01-09T09:00:00+02:00", "2027-01-10T23:30:00+02:00", "2027-01-11T00:30:00+02:00"]) expect(days({}, at(now))).toBe("2027-01-11 next");
  expect(days({}, at("2026-12-31T20:00:00+02:00"))).toBe("2027-01-01 next");
  // The nights when the clocks change
  expect(days({}, at("2027-03-28T03:30:00+03:00"))).toBe("2027-03-29 next");
  for (const twice of ["+03:00", "+02:00"]) expect(days({}, at(`2027-10-31T03:30:00${twice}`))).toBe("2027-11-01 next");
});

test("weeks begin on Monday, and at the weekend this week is the coming one, which is said", () => {
  expect(days({ when: "today" })).toBe("2027-01-07");
  expect(days({ when: "tomorrow" }, at("2026-12-31T23:30:00+02:00"))).toBe("2027-01-01");
  expect(days({ when: "this_week" })).toBe("2027-01-04 2027-01-10");
  expect(days({ when: "next_week" })).toBe("2027-01-11 2027-01-17");
  expect(days({ when: "this_week" }, at("2026-12-28T00:30:00+02:00"))).toBe("2026-12-28 2027-01-03");
  expect(days({ when: "this_week" }, at("2027-01-01T12:00:00+02:00"))).toBe("2026-12-28 2027-01-03");
  for (const now of ["2027-01-09T00:30:00+02:00", "2027-01-10T23:30:00+02:00"]) for (const when of ["this_week", "next_week"] as const) expect(days({ when }, at(now))).toBe("2027-01-11 2027-01-17 moved");
});

test("dates win over a word, one alone is that day, and 14 days are the most", () => {
  expect(days({ from: "2027-01-05" })).toBe("2027-01-05");
  expect(days({ to: "2027-01-08" })).toBe("2027-01-07 2027-01-08");
  expect(days({ from: "2027-01-04", to: "2027-01-17", when: "today" })).toBe("2027-01-04 2027-01-17");
  // Not given, as assistants say it
  expect(days({ when: "today", from: "", to: null })).toBe("2027-01-07");
  for (const [asked, why] of [
    [{ from: "2027-01-04", to: "2027-01-18" }, /at most 14 days/],
    [{ from: "2027-01-05", to: "2027-01-04" }, /ends before it starts/],
    [{ from: "2027-02-30" }, /"2027-02-30" isn't a day.*Today is Thursday 7 January 2027/],
    [{ from: "11.1." }, /such as 2027-01-08/],
    [{ from: "2036-01-05" }, /too far away/],
  ] as const) expect(() => days(asked)).toThrow(why);
});

test("a row of days is said by its ends, over a weekend too", () => {
  expect(sayDays(["2027-01-04"])).toBe("Mon 4 January");
  expect(sayDays(["2027-01-04", "2027-01-05", "2027-01-06"])).toBe("Mon 4 – Wed 6 January");
  expect(sayDays(["2026-12-31", "2027-01-01", "2027-01-04", "2027-01-06"])).toBe("Thu 31 December – Mon 4 January, Wed 6 January");
});
