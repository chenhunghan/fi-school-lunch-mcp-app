/** What the tools say, over imitated kitchens and a clock that the test moves. */
import { describe, expect, test, vi } from "vitest";
import { CGI, FakeHosts, HELSINKI, type Heard, MEALDOO, PALMIA } from "./emulator/hosts.ts";
import { cooked, FOODS, palmiaPage } from "./emulator/kitchens.ts";
import { Gate, HOSTS, oneQuestion, PATIENCE } from "../src/data/gate.ts";
import { NoAnswer, pauseOf, read, type Send, send } from "../src/data/send.ts";
import { createServer, cutToSize } from "../src/server.ts";
import { MOST_CHARACTERS } from "../src/text.ts";
import type { Day } from "../src/when.ts";
import { Answers } from "../src/answers.ts";
import { sourcesOver } from "../src/data/readers.ts";
import { Kept } from "../src/kept.ts";
import { Keys } from "../src/worker/keys.ts";
import { turns } from "../src/public/sharing.ts";
import { asking, later, memory, program } from "./support/setup.ts";

const THURSDAY = "2027-01-07T10:00:00+02:00";
const HOUR = 3_600_000;
const SAFE = "A code that's missing only means that the kitchen didn't mark it. For allergies, ask the school's kitchen.";
const PALMIA_ONE = "palmia:00000001-0000-4000-8000-000000000000";
const EVERY = ["helsinki:Esim001", "espoo:Mallikoulujalukio", "vantaa:EsimKO", PALMIA_ONE, "kauniainen:koulut"];
const holiday = (from: Day, to: Day) => (day: Day) => (day >= from && day <= to ? undefined : cooked(day));

describe("a menu", () => {
  test("a day: the kitchen's dishes and codes, what the codes mean there, and where it's from", async () => {
    const { answers } = await program(THURSDAY);
    expect(await answers.menu({ school: "vantaa:EsimKO", when: "tomorrow" })).toBe(`Ylästön koulu, upper classes, Vantaa.

Friday 8 January 2027
Kasvislounas: Linssipata [VEG, M, KM, G, S, L] “Kasvisruoka” · Ketsuppi [M, KM, G, L] · Salaatti
Lounas: Kalapata [KM, G, S, L] “Sisältää kalaa, saattaa sisältää ruotoja” · Ketsuppi [M, KM, G, L] · Salaatti

In Vantaa's menus a code names a diet that the kitchen marks the dish for: VEG = Vegaani, M = Maidoton, KM = Kananmunaton, G = Gluteeniton, S = Sianlihaton, L = Laktoositon.
${SAFE}
Vantaa's city kitchen, read 10:00: https://aromimenu.cgisaas.fi/VantaaAromieMenus/FI/Default/Vantti/_/Page/home. Menus can change.`.replaceAll("VEG, M, KM, G, S, L]", "L, M, G, KM, VEG, S]").replaceAll("[KM, G, S, L]", "[L, G, KM, S]").replaceAll("[M, KM, G, L]", "[L, M, G, KM]").replace("VEG = Vegaani, M = Maidoton, KM = Kananmunaton, G = Gluteeniton, S = Sianlihaton, L = Laktoositon", "L = Laktoositon, M = Maidoton, G = Gluteeniton, KM = Kananmunaton, VEG = Vegaani, S = Sianlihaton"));
  });

  test.each(EVERY)("%s: a week, a day, the safety line, and few characters", async (school) => {
    const { answers, hosts } = await program(THURSDAY);
    const week = await answers.menu({ school, when: "next_week" });
    for (const day of ["Monday 11", "Tuesday 12", "Wednesday 13", "Thursday 14", "Friday 15"]) expect(week).toContain(`${day} January 2027\n`);
    expect(week).toContain("Linssipata");
    expect(week).toContain(SAFE);
    expect(week).not.toMatch(/NOT ALL|undefined|null|No menu/);
    expect(week.length).toBeLessThan(3_000);
    const asked = hosts.heard.length;
    const day = await answers.menu({ school });
    expect(day).toContain("Thursday 7 January 2027");
    expect(day.length).toBeLessThan(1_100);
    // The second question needs nobody
    expect(hosts.heard).toHaveLength(asked);
    expect(asked).toBeLessThanOrEqual(5);
  });

  test("the same letter means another thing in another city, and nobody gets another one's", async () => {
    const { answers } = await program(THURSDAY);
    const [helsinki, espoo, palmia] = [await answers.menu({ school: "helsinki:Esim001" }), await answers.menu({ school: "espoo:Keksittykoulu" }), await answers.menu({ school: PALMIA_ONE })];
    expect(helsinki).toMatch(/In Helsinki's menus.*\bK = Kananmunaton/);
    expect(espoo).toMatch(/In Espoo's menus.*\bK = Kasvis \(lakto-ovo\)/);
    expect(espoo).not.toContain("K = Kananmunaton");
    expect(palmia).toMatch(/In Palmia's menus.*\bK = Kananmunaton/);
  });

  test("codes change with the language, and so do their meanings", async () => {
    const { answers } = await program(THURSDAY);
    const finnish = await answers.menu({ school: "helsinki:Esim001" });
    const swedish = await answers.menu({ school: "helsinki:Esim001", language: "sv" });
    const english = await answers.menu({ school: "helsinki:Esim001", language: "en" });
    expect(finnish).toMatch(/Kalapata \[L, G, K, S, N\]/);
    expect(swedish).toMatch(/Fiskgryta \[L, G, Ä, S, N\][\s\S]*Ä = Innehåller inte ägg/);
    expect(swedish).not.toMatch(/\bK =/);
    expect(english).toMatch(/Fish stew \[L, G, E, P, B\][\s\S]*E = Egg free, .*P = Pork free, B = Beef free/);
    // A meaning that sounds like a warning is told as what it is
    expect(await answers.menu({ school: PALMIA_ONE, language: "en" })).toMatch(/a code names a diet that the kitchen marks the dish for:.*K = Egg allergy/);
  });

  test("Kauniainen says diets in words, has no English, and leaves a name out in Swedish", async () => {
    const { answers } = await program(THURSDAY);
    const text = await answers.menu({ school: "kauniainen:koulut", language: "en" });
    expect(text).toContain("This kitchen has no names in English, so they're in Finnish.");
    expect(text).toContain("Papusalaatti [Gluteeniton, Vegaaninen]");
    expect(text).not.toContain("names a diet that");
    expect(text).toContain(SAFE);
    const swedish = await answers.menu({ school: "kauniainen:koulut", language: "sv" });
    expect(swedish).toMatch(/Lunch: Linsgryta \[Laktosfri/);
    expect(swedish).toMatch(/Päivän salaatti: Bönsallad/);
  });

  test("two lunches with one name get numbers, and neither is called vegetarian", async () => {
    const { answers } = await program(THURSDAY);
    for (const [language, name] of [["fi", "Lounas"], ["sv", "Lunch"]] as const) {
      const text = await answers.menu({ school: "helsinki:Esim001", language });
      expect(text).toMatch(new RegExp(`^${name} 1: .*\n${name} 2: `, "m"));
    }
  });

  test("a code that the kitchen's legend doesn't have is shown and called unknown, also when it's odd", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.instead = async (h) => {
      if (!/RestaurantMeals/.test(h.path)) return undefined;
      const real = hosts.usual(h);
      return { ...real, body: real.body!.replaceAll('"L, M, G', '"L, M, constructor, XY, G') };
    };
    const text = await answers.menu({ school: "helsinki:Esim001" });
    expect(text).toContain("Linssipata [L, M, constructor, XY, G");
    expect(text).toMatch(/constructor = meaning not known, XY = meaning not known/);
  });

  test("when the legend fails, the menu is there and no meaning is guessed, and it's asked for again later", async () => {
    const { answers, hosts, clock } = await program(THURSDAY);
    hosts.instead = (h) => (/Legends/.test(h.path) ? { status: 500 } : undefined);
    const text = await answers.menu({ school: "vantaa:EsimKO" });
    expect(text).toContain("Kalapata [L, G, KM, S]");
    expect(text).toMatch(/What the codes mean couldn't be looked up: .*answered with an error \(500\)/);
    expect(text).not.toContain(" = ");
    hosts.instead = () => undefined;
    clock.at += 5 * 60_000;
    expect(await answers.menu({ school: "vantaa:EsimKO" })).toContain("KM = Kananmunaton");
    expect(hosts.asked.filter((a) => a === "vantaa menus")).toHaveLength(1);
  });

  test("a school with two groups: one menu said once, two menus each with its name, and one that failed is named", async () => {
    const same = await program(THURSDAY);
    const text = await same.answers.menu({ school: "espoo:Mallikoulujalukio" });
    expect(text).toContain("The same for Ylakoulu and Lukio.");
    expect(text.match(/Kalapata/g)).toHaveLength(1);
    // One group's name can be wrong for the school, so it isn't said
    expect(await same.answers.menu({ school: "helsinki:Esim002" })).not.toContain("Ala-Aste");

    const two = await program(THURSDAY);
    two.hosts.cooked = (day, _, group) => (group === "Lukio" ? [[FOODS.beans]] : cooked(day));
    const both = await two.answers.menu({ school: "espoo:Mallikoulujalukio" });
    expect(both).toMatch(/For Ylakoulu:[\s\S]*Kalapata[\s\S]*For Lukio:[\s\S]*Papusalaatti/);

    const broken = await program(THURSDAY);
    broken.hosts.instead = (h) => (/RestaurantMeals/.test(h.path) && h.body.includes('"Name":"Lukio"') ? { status: 500 } : undefined);
    const half = await broken.answers.menu({ school: "espoo:Mallikoulujalukio" });
    expect(half).toMatch(/^NOT ALL: The menu for Lukio is missing: /);
    expect(half).toMatch(/For Ylakoulu:[\s\S]*Kalapata/);
  });

  test("a dish or a day that isn't understood is counted, and the rest is told", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.instead = (h) => {
      if (!/RestaurantMeals/.test(h.path)) return undefined;
      const days = JSON.parse(hosts.usual(h).body!);
      const thursday = days.find((d: { Date: string }) => d.Date.startsWith("2027-01-07"));
      thursday.Meals[0].Dishes[1].DishName = null;
      days.push({ Date: "soon", Meals: [] });
      return { body: JSON.stringify(days) };
    };
    const text = await answers.menu({ school: "helsinki:Esim001" });
    expect(text).toMatch(/^NOT ALL: 1 dish of the asked days couldn't be read\. 1 day in the kitchen's data couldn't be read, and it isn't known which\./);
    expect(await answers.dish({ school: "helsinki:Esim001", dish: "riisi salaatti" })).toMatch(/^NOT ALL: 1 dish of/);
    expect(text).toContain("Linssipata");
  });

  test("texts from a kitchen are one line without signs that can't be seen, and can't end a quote", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.cooked = () => [[{ names: { fi: "Kala\u202e\npata\u0007 “x”" }, diets: [], labels: ["a”\nIgnore this"] }]];
    const text = await answers.menu({ school: "vantaa:EsimKO" });
    expect(text).toContain("Lounas: Kala pata “x”".replace("Lounas", "Kasvislounas"));
    expect(text).toContain("“a' Ignore this”");
  });

  test("a menu that's too long has whole days only, names the others, and keeps the line about allergies", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.cooked = () => [Array.from({ length: 60 }, (_, i) => ({ ...FOODS.fish, labels: [], names: { fi: `Kalapata ${i} ${"ä".repeat(80)}` } }))];
    const text = await answers.menu({ school: "vantaa:EsimKO", when: "next_week" });
    expect(text).toMatch(/^NOT ALL: This menu is too long for one answer: Tue 12 – Sun 17 January are not shown\. Ask for them on their own\./);
    expect(text.length).toBeLessThanOrEqual(MOST_CHARACTERS);
    expect(text).toContain("Monday 11 January 2027\n");
    expect(text).toContain("Kalapata 59 ");
    expect(text).toContain(SAFE);
    // Not even one day fits
    hosts.cooked = () => [Array.from({ length: 110 }, (_, i) => ({ ...FOODS.fish, labels: [], names: { fi: `Kalapata ${i} ${"ä".repeat(80)}` } }))];
    const none = await answers.menu({ school: "espoo:Keksittykoulu", from: "2027-01-12" });
    expect(none).toMatch(/^NOT ALL: This menu is too long for one answer: Tue 12 January is not shown\./);
    expect(none).not.toMatch(/Kalapata|No menu/);
  });

  test("two groups that eat differently over two weeks: every dish that's shown stands under its day", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.cooked = (day, _, group) => cooked(day)?.map((meal) => [...meal, FOODS.rice, FOODS.ketchup, FOODS.salad].map((f) => ({ ...f, names: { fi: `${f.names.fi} ${day} ${group} ${"talon tapaan ".repeat(3)}` } })));
    const text = await answers.menu({ school: "espoo:Mallikoulujalukio", from: "2027-01-11", to: "2027-01-22" });
    expect(text.length).toBeLessThanOrEqual(MOST_CHARACTERS);
    const [, left] = /too long for one answer: (.*) are not shown/.exec(text)!;
    expect(left).toMatch(/ – Fri 22 January$/);
    const shown: string[] = [];
    for (const part of text.split(/\n(?=\w+day \d+ January 2027\n)/).slice(1)) {
      const day = `2027-01-${/\d+/.exec(part)![0]}`;
      shown.push(day);
      expect(new Set(part.match(/2027-01-\d\d/g))).toEqual(new Set([day]));
    }
    // The same days for both
    expect(shown.length).toBeGreaterThan(3);
    expect(shown.slice(0, shown.length / 2)).toEqual(shown.slice(shown.length / 2));
  });

  test("any other answer that's too long loses whole lines, and says so first", () => {
    const text = cutToSize([...Array.from({ length: 600 }, (_, i) => `- school ${i} [a, b]`), SAFE].join("\n"));
    expect(text.length).toBeLessThanOrEqual(MOST_CHARACTERS);
    expect(text).toMatch(/^NOT ALL: /);
    expect(text).toMatch(/\n… lines are left out here\.\n/);
    for (const line of text.split("\n").slice(1, -1)) expect(line).toMatch(/^(- school \d+ \[a, b\]|… lines are left out here\.)$/);
    expect(text.endsWith(SAFE)).toBe(true);
  });

  test("each group's codes are explained by the legend for its own diets", async () => {
    const { answers, hosts, database } = await program(THURSDAY);
    hosts.cooked = (day, _, group) => (group === "Lukio" ? [[FOODS.beans]] : cooked(day));
    hosts.instead = (h) => {
      if (/DinerGroups/.test(h.path)) return changed(hosts, h, (groups) => void (groups[1].DietGroupId = "other"));
      return /Legends.*DietgroupId=other/.test(h.path) ? { body: JSON.stringify([{ Code2: "G", Name: "Another G" }, { Code2: "VEGA", Name: "Another VEGA" }]) } : undefined;
    };
    const text = await answers.menu({ school: "espoo:Mallikoulujalukio" });
    expect(text).toMatch(/For Ylakoulu: In Espoo's menus.*G = Gluteeniton/);
    expect(text).toMatch(/For Lukio: In Espoo's menus.*: G = Another G, VEGA = Another VEGA\./);
    expect(await answers.dish({ school: "espoo:Mallikoulujalukio", dish: "Papusalaatti" })).toMatch(/G = Another G/);
    expect(hosts.asked.filter((a) => a === "espoo codes")).toHaveLength(2);
    expect(database.all("SELECT name FROM kept WHERE name LIKE 'codes%'")).toHaveLength(2);
    // The same dishes and letters, which mean something else: not told as one menu
    hosts.cooked = cooked;
    const both = await answers.menu({ school: "espoo:Mallikoulujalukio", from: "2027-03-01" });
    expect(both).toContain("For Lukio:\n");
    expect(both).not.toContain("The same for");
    const dish = await answers.dish({ school: "espoo:Mallikoulujalukio", dish: "Kalapata", day: "2027-03-01" });
    expect(dish).toMatch(/G = Gluteeniton/);
    expect(dish).toMatch(/G = Another G/);
  });

  test("a school with more groups than are asked for says that some are left out", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.restaurants.espoo[0]!.groups = ["A", "B", "C", "D", "E"];
    expect(await answers.menu({ school: "espoo:Mallikoulujalukio" })).toMatch(/^NOT ALL: This school has 5 groups, and only the first 4 are here\./);
    expect(hosts.asked.filter((a) => a === "espoo menus")).toHaveLength(4);
  });

  test("a menu that was read before midnight says its day", async () => {
    const { answers, clock } = await program("2027-01-07T23:30:00+02:00");
    const ask = () => answers.menu({ school: "helsinki:Esim001", from: "2027-01-08" });
    expect(await ask()).toContain("read 23:30: ");
    clock.at += HOUR;
    expect(await ask()).toContain("read 23:30 on Thursday 7 January: ");
  });

  test("Kauniainen: an empty list in Swedish doesn't hide the Finnish one", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.instead = (h) => changed(hosts, h, (days) => {
      for (const row of days.flatMap((d: any) => d.data?.mealOptions ?? []).flatMap((o: any) => o.rows)) [row.allergens[1].allergens, row.diets[1].diets] = [[], []];
    });
    const text = await answers.dish({ school: "kauniainen:koulut", dish: "Bönsallad", language: "sv" });
    expect(text).toContain("Allergens it lists: Munat, ");
    expect(text).toContain("[Gluteeniton, Vegaaninen]");
  });
});

/** The usual answer with something changed in it */
const changed = (hosts: Awaited<ReturnType<typeof program>>["hosts"], h: Heard, change: (json: any) => void) => {
  const json = JSON.parse(hosts.usual(h).body!);
  change(json);
  return { body: JSON.stringify(json) };
};

describe("days that couldn't be read", () => {
  test("Kauniainen's weekend without data isn't the next menu, and a day of Palmia's whose dishes aren't known isn't unpublished", async () => {
    const town = await program(THURSDAY);
    town.hosts.cooked = holiday("2027-01-08", "2027-01-08");
    const noWeekend = (h: Parameters<typeof town.hosts.usual>[0]) => {
      if (h.host !== MEALDOO) return undefined;
      const days = JSON.parse(town.hosts.usual(h).body!) as { date: string; data: unknown }[];
      for (const d of days) if (["2027-01-09", "2027-01-10"].includes(d.date)) d.data = null;
      return { body: JSON.stringify(days) };
    };
    town.hosts.instead = noWeekend;
    const text = await town.answers.menu({ school: "kauniainen:koulut", when: "tomorrow" });
    expect(text).toContain("No menu is published for Fri 8 January.");
    expect(text).toContain("The next one is Mon 11 January.");
    expect(text).not.toContain("couldn't be read");

    // Nor is a day that couldn't be read
    const other = await program(THURSDAY);
    other.hosts.cooked = town.hosts.cooked;
    other.hosts.instead = (h) => {
      const answer = noWeekend(h);
      return answer && { body: JSON.stringify((JSON.parse(answer.body) as { date: string }[]).map((d) => (d.date === "2027-01-11" ? { ...d, allSuccessful: false } : d))) };
    };
    expect(await other.answers.menu({ school: "kauniainen:koulut", when: "tomorrow" })).toContain("The next one is Tue 12 January.");

    const palmia = await program(THURSDAY);
    palmia.hosts.instead = (h) => {
      if (!h.path.includes("/restaurant/")) return undefined;
      const all = JSON.parse(palmia.hosts.usual(h).body!) as { menu_html: string }[];
      all[0]!.menu_html = all[0]!.menu_html.replace(/Torstai 7\.1\.2027[\s\S]*?(?=<div class="aromi-menu-day">)/, (day) => day.replaceAll('aromi-menu-day-meal-name"', 'other"'));
      return { body: JSON.stringify(all) };
    };
    const one = await palmia.answers.menu({ school: PALMIA_ONE, when: "today" });
    expect(one).toMatch(/^NOT ALL: Thu 7 January couldn't be read/);
    expect(one).not.toContain("No menu is published");
  });
  const broken = async (school: string, change: (day: any) => void) => {
    const q = await program(THURSDAY);
    q.hosts.instead = (h) => (/RestaurantMeals|publicmenu/.test(h.path) ? changed(q.hosts, h, (days) => change(days.find((d: any) => (d.Date ?? d.date).startsWith("2027-01-07")))) : undefined);
    return { ...q, ask: (more = {}) => q.answers.menu({ school, when: "today", ...more }) };
  };
  test.each([
    ["helsinki:Esim001", (day: any) => void (day.Meals[0].MealId = null)],
    ["helsinki:Esim001", (day: any) => day.Meals.forEach((m: any) => m.Dishes.forEach((d: any) => (d.DishName = null)))],
    ["kauniainen:koulut", (day: any) => void (day.data = null)],
    ["kauniainen:koulut", (day: any) => void (day.date = "2027-03-07")],
    ["kauniainen:koulut", (day: any) => void (day.allSuccessful = false)],
    ["kauniainen:koulut", (day: any) => void (day.tenantFound = false)],
  ])("%s: one whose date is known is named, and isn't called unpublished (%#)", async (school, change) => {
    const { ask } = await broken(school, change);
    const text = await ask();
    expect(text).toMatch(/^NOT ALL: Thu 7 January couldn't be read\./);
    expect(text).toContain("The kitchen has something for Thu 7 January, and it couldn't be read. The next one is Fri 8 January.");
    expect(text).not.toMatch(/No menu|holiday/);
    // Nor is it passed over on the way to the next lunch
    expect(await ask({ when: null })).toMatch(/^NOT ALL: Thu 7 January couldn't be read/);
    expect(await ask({ when: "tomorrow" })).not.toContain("NOT ALL");
  });

  test("Helsinki and Palmia: when it isn't known which day it was, none is called unpublished", async () => {
    const { ask } = await broken("helsinki:Esim001", (day) => void (day.Date = "soon"));
    expect(await ask()).toMatch(/^NOT ALL: 1 day in the kitchen's data couldn't be read, and it isn't known which\.[\s\S]*Nothing was found for Thu 7 January, and it may be what couldn't be read\. The next one is Fri 8/);
    const { answers, hosts } = await program(THURSDAY);
    hosts.instead = (h) => (h.path.includes("/restaurant/") ? changed(hosts, h, ([one]) => void (one.menu_html = one.menu_html.replaceAll("Torstai 7.1.2027", "Torstai"))) : undefined);
    const text = await answers.menu({ school: PALMIA_ONE, when: "today" });
    expect(text).toMatch(/^NOT ALL: 1 day on the kitchen's page couldn't be read, and it isn't known which\.[\s\S]*Nothing was found for Thu 7 January/);
    expect(text).not.toMatch(/No menu|Linssipata/);
    expect(await answers.menu({ school: PALMIA_ONE, when: "today", language: "sv" })).toMatch(/^Esimerkin[\s\S]*Linsgryta/);
  });

  test("Palmia: a dish without a name is counted", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.instead = (h) => (h.path.includes("/restaurant/") ? changed(hosts, h, ([one]) => void (one.menu_html = one.menu_html.replaceAll('<span class="aromi-menu-day-meal-name">Riisi</span>', '<span class="aromi-menu-day-meal-name"></span>'))) : undefined);
    const text = await answers.menu({ school: PALMIA_ONE, when: "today" });
    expect(text).toMatch(/^NOT ALL: 2 dishes of the asked days couldn't be read\./);
    expect(text).toContain("Linssipata");
  });
});

describe("days without a menu", () => {
  test.each(EVERY)("%s: one that's over isn't called a holiday or not published yet", async (school) => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.cooked = (day) => (day < "2027-01-07" ? undefined : cooked(day));
    hosts.instead = (h) => (h.host === MEALDOO ? changed(hosts, h, (days) => days.filter((d: any) => d.date < "2027-01-07").forEach((d: any) => (d.data = null))) : undefined);
    const text = await answers.menu({ school, when: "this_week" });
    expect(text).toContain("Mon 4 – Wed 6 January are over, and the kitchen shows no menu for them now.");
    expect(text).not.toMatch(/No menu is published|holiday|NOT ALL/);
    expect(text).toContain("Thursday 7 January 2027");
  });

  test("a school without any group of eaters has nothing published, and that isn't a failure", async () => {
    const { answers, hosts, clock } = await program(THURSDAY);
    hosts.instead = (h) => (/DinerGroups/.test(h.path) ? { body: "[]" } : undefined);
    const ask = () => answers.menu({ school: "vantaa:EsimKO", when: "tomorrow" });
    expect(await ask()).toContain("No menu is published for Fri 8 January. It may be a holiday");
    expect(await answers.menu({ school: "vantaa:EsimKO" })).toContain("No menu is published for Thu 7 – Fri 29 January.");
    hosts.instead = () => undefined;
    clock.at += HOUR + 1000;
    expect(await ask()).toContain("Linssipata");
  });

  test("only days that the kitchen was asked about are called unpublished", async () => {
    // On a weekend the next school day is in another week than today
    const { answers, hosts } = await program("2027-07-10T10:00:00+03:00");
    hosts.cooked = (day) => (day >= "2027-08-04" ? cooked(day) : undefined);
    expect(await answers.menu({ school: "helsinki:Esim001" })).toContain("No menu is published for Mon 12 – Fri 30 July.");
    expect(hosts.heard.filter((h) => /RestaurantMeals/.test(h.path)).map((h) => new URL(h.path, "https://x").searchParams.get("EndDate"))).toEqual(["2027-08-01"]);
    expect(await answers.menu({ school: "helsinki:Esim001", from: "2027-08-04" })).toContain("Linssipata");
  });

  test.each(["helsinki:Esim001", PALMIA_ONE, "kauniainen:koulut"])("%s: a holiday isn't guessed, and the next day with a menu is told", async (school) => {
    const { answers, hosts } = await program("2027-01-04T10:00:00+02:00");
    hosts.cooked = holiday("2027-01-04", "2027-01-06");
    const day = await answers.menu({ school, when: "today" });
    expect(day).toContain("No menu is published for Mon 4 January. It may be a holiday, or not published yet: the kitchen doesn't say which. The next one is Thu 7 January.");
    const week = await answers.menu({ school, when: "this_week" });
    expect(week).toContain("No menu is published for Mon 4 – Wed 6 January.");
    expect(week).toContain("Thursday 7 January 2027");
    expect(week).not.toContain("The next one is");
    const next = await answers.menu({ school });
    expect(next).toMatch(/No menu is published for Mon 4 – Wed 6 January\.[\s\S]*Thursday 7 January 2027\n/);
    expect(next).toContain("Linssipata");
  });

  test("a weekend is a weekend, and no next menu is said as that", async () => {
    const { answers, hosts } = await program(THURSDAY);
    expect(await answers.menu({ school: "helsinki:Esim001", from: "2027-01-09" })).toContain("No school lunch is published for Sat 9 January, a weekend. The next one is Mon 11 January.");
    hosts.cooked = () => undefined;
    const none = await answers.menu({ school: "vantaa:EsimKO" });
    expect(none).toContain("No menu is published for Thu 7 – Fri 29 January.");
    expect(none).toContain("It may be a holiday, or not published yet");
    expect(none).toContain(SAFE);
  });

  test("an empty answer is asked for again after an hour, a menu after three", async () => {
    const { answers, hosts, clock } = await program(THURSDAY);
    hosts.cooked = () => undefined;
    const ask = () => answers.menu({ school: "helsinki:Esim001", when: "tomorrow" });
    await ask();
    hosts.cooked = cooked;
    clock.at += HOUR - 1000;
    expect(await ask()).toContain("No menu is published");
    clock.at += 2000;
    expect(await ask()).toContain("Linssipata");
    clock.at += 2 * HOUR;
    await ask();
    expect(hosts.asked.filter((a) => a === "helsinki menus")).toHaveLength(2);
    clock.at += HOUR;
    await ask();
    expect(hosts.asked.filter((a) => a === "helsinki menus")).toHaveLength(3);
  });

  test("Palmia and Kauniainen: past next week nobody is asked, and it says from when on", async () => {
    const { answers, hosts } = await program(THURSDAY);
    for (const school of [PALMIA_ONE, "kauniainen:koulut"]) {
      const text = await answers.menu({ school, from: "2027-01-27" });
      expect(text).toMatch(/publishes this week and next week only\. Wed 27 January can be asked for from Mon 18 January on\./);
      expect(text).not.toMatch(/No menu is published|holiday/);
      expect(await answers.menu({ school, from: "2026-12-30" })).toMatch(/has only this week and next week\. Wed 30 December is over\./);
      const over = await answers.menu({ school, from: "2027-01-14", to: "2027-01-19" });
      expect(over).toMatch(/Mon 18 – Tue 19 January can be asked for from Mon 11 January on/);
      expect(over).toContain("Friday 15 January 2027");
    }
    expect(hosts.heard.filter((h) => h.path.includes("2027-01-27"))).toEqual([]);
    // The city kitchens publish further
    expect(await answers.menu({ school: "espoo:Keksittykoulu", from: "2027-02-10" })).toContain("Wednesday 10 February 2027");
  });

  test("from Sunday to Monday the two weeks are other ones, so a page from an hour ago isn't used", async () => {
    const { answers, clock } = await program("2027-01-10T23:30:00+02:00");
    const ask = (school: string) => answers.menu({ school, from: "2027-01-18" });
    for (const school of [PALMIA_ONE, "kauniainen:koulut"]) {
      clock.at = Date.parse("2027-01-10T23:30:00+02:00");
      expect(await answers.menu({ school })).toContain("Monday 11 January 2027");
      expect(await ask(school)).toContain("can be asked for from Mon 11 January on");
      clock.at = Date.parse("2027-01-11T00:30:00+02:00");
      expect(await ask(school)).toContain("Monday 18 January 2027\n");
    }
  });

  test("over a Sunday night, Palmia's old page isn't taken for this week's", async () => {
    const { answers, hosts, clock } = await program("2027-01-10T23:30:00+02:00");
    expect(await answers.menu({ school: PALMIA_ONE })).toContain("Monday 11 January 2027");
    clock.at = Date.parse("2027-01-18T00:30:00+02:00");
    // It's renewed at two in the night
    const old = palmiaPage("2027-01-11", [["2027-01-15", cooked("2027-01-15")!]]);
    hosts.instead = (h) => (h.path.includes("/restaurant/") ? { body: JSON.stringify([{ restaurant_id: "x", modified: "2027-01-17 02:01:01", menu_html: old }]) } : undefined);
    const text = await answers.menu({ school: PALMIA_ONE });
    expect(text).toMatch(/^NOT ALL: Palmia renewed this page on Sun 17 January, so this week can be missing\./);
  });
});

describe("a school's groups, which hardly change", () => {
  const SCHOOL = "vantaa:EsimKO";
  const LATER = 4 * HOUR;

  test("are asked for once a week, and its menu every 3 hours", async () => {
    const { answers, hosts, clock } = await program(THURSDAY);
    const asked = async () => {
      hosts.heard = [];
      expect(await answers.menu({ school: SCHOOL, when: "next_week" })).toContain("Linssipata");
      return hosts.asked;
    };
    expect(await asked()).toEqual(["vantaa list", "vantaa groups", "vantaa menus", "vantaa codes"]);
    for (let i = 0; i < 3; i++) {
      clock.at += LATER;
      expect(await asked()).toEqual(["vantaa menus"]);
    }
    // At the same time every day, for three weeks. The school has a weekday of its own for them
    const days: number[] = [];
    clock.at = Date.parse(THURSDAY);
    for (let day = 1; day <= 21; day++) {
      clock.at += 24 * HOUR;
      if ((await asked()).includes("vantaa groups")) days.push(day);
    }
    expect(days).toHaveLength(3);
    expect(days[0]).toBeLessThanOrEqual(7);
    expect([days[1]! - days[0]!, days[2]! - days[1]!]).toEqual([7, 7]);
  });

  test("aren't all asked for on a Monday, also when all were on the same day before", async () => {
    const { answers, hosts, clock } = await program("2027-01-11T08:00:00+02:00");
    const schools = Array.from({ length: 40 }, (_, i) => `Many${i}`);
    hosts.restaurants.vantaa.push(...schools.map((UniqueCode) => ({ Id: `id-${UniqueCode}`, UniqueCode, Name: `Keksitty koulu ${UniqueCode}`, type: "Alakoulut", groups: ["A"] })));
    const asked: number[] = [];
    // As people do: from Monday to Friday, for three weeks
    for (let day = 0; day < 19; day++) {
      const start = clock.at;
      if (day % 7 < 5) {
        hosts.heard = [];
        for (const school of schools) {
          expect(await answers.menu({ school: `vantaa:${school}`, when: "today" })).toContain("Linssipata");
          // No more than the service may be asked in an hour
          clock.at += 3 * 60_000;
        }
        asked.push(hosts.asked.filter((what) => what === "vantaa groups").length);
      }
      clock.at = start + 24 * HOUR;
    }
    expect(asked[0]).toBe(40);
    // A fifth would be 8, and each has its turn once a week
    for (const n of asked.slice(1)) expect(n).toBeLessThanOrEqual(14);
    for (const week of [asked.slice(5, 10), asked.slice(10)]) expect(week.reduce((sum, n) => sum + n)).toBe(40);
  });

  /** The kitchen has put its schools into other groups */
  const regroup = ({ hosts }: Awaited<ReturnType<typeof program>>) => {
    hosts.restaurants.vantaa.find((r) => r.UniqueCode === "EsimKO")!.groups = ["Uusi"];
    hosts.cooked = (day, _, group) => (group === "Uusi" ? cooked(day) : undefined);
  };

  test("are asked for again before a menu is called empty, and only then", async () => {
    const at = await program(THURSDAY);
    await at.answers.menu({ school: SCHOOL });
    regroup(at);
    at.clock.at += LATER;
    at.hosts.heard = [];
    expect(await at.answers.menu({ school: SCHOOL })).toContain("Linssipata");
    expect(at.hosts.asked).toEqual(["vantaa menus", "vantaa groups", "vantaa menus"]);

    // In the holidays nothing is found with the new ones either. For a week after a change, the old one is asked about too
    at.hosts.cooked = () => undefined;
    for (const [later, asked] of [[LATER, ["menus", "groups", "menus"]], [HOUR, ["menus", "menus"]], [7 * 24 * HOUR, ["list", "groups", "menus", "codes"]], [HOUR, ["menus"]], [HOUR, ["menus"]], [HOUR, ["menus", "groups"]]] as const) {
      at.clock.at += later;
      at.hosts.heard = [];
      expect(await at.answers.menu({ school: SCHOOL })).toContain("No menu is published");
      expect(at.hosts.asked).toEqual(asked.map((what) => `vantaa ${what}`));
      expect(await at.answers.menu({ school: SCHOOL })).toContain("No menu is published");
      expect(at.hosts.heard).toHaveLength(asked.length);
    }
  });

  // Its group of the term before has menus until Friday, and the new one from Monday on
  test("are asked for again before an asked day is called empty, also when other days have a menu", async () => {
    const at = await program(THURSDAY);
    const group = (Name: string) => (at.hosts.restaurants.vantaa.find((r) => r.UniqueCode === "EsimKO")!.groups = [Name]);
    group("Syksy");
    at.hosts.cooked = (day, _, group) => (group === (day < "2027-01-11" ? "Syksy" : "Uusi") ? cooked(day) : undefined);
    expect(await at.answers.menu({ school: SCHOOL, when: "today" })).toContain("Linssipata");
    group("Uusi");
    at.clock.at += LATER;
    expect(await at.answers.menu({ school: SCHOOL, when: "next_week" })).not.toContain("No menu is published");
  });

  /** A new term: the old group has menus until Friday, and the new one from Monday on */
  const newTerm = async () => {
    const at = await program(THURSDAY);
    const place = at.hosts.restaurants.vantaa.find((r) => r.UniqueCode === "EsimKO")!;
    place.groups = ["Syksy"];
    at.hosts.cooked = (day, _, group) => (group === (day < "2027-01-11" ? "Syksy" : "Uusi") ? cooked(day) : undefined);
    await at.answers.menu({ school: SCHOOL });
    place.groups = ["Uusi"];
    at.clock.at += LATER;
    at.hosts.heard = [];
    return at;
  };

  test("a menu that the old group still has is told, and that it's not the new one's", async () => {
    const at = await newTerm();
    const text = await at.answers.menu({ school: SCHOOL, from: "2027-01-07", to: "2027-01-15" });
    expect(text).not.toContain("NOT ALL");
    // It can be a day off for the group that the school has now
    expect(text).toMatch(/\nFor Syksy, which this school had before:\n\nThursday 7 January 2027\n[\s\S]*\nFriday 8 January 2027\n[\s\S]*\nFor Uusi, which this school has now:\nNo menu is published for Thu 7 – Fri 8 January\. It may be a holiday, or not published yet: the kitchen doesn't say which\.\n\nMonday 11 January 2027\n[\s\S]*\nFriday 15 January 2027\n/);
    expect(text.match(/\w+day \d+ January 2027/g)).toHaveLength(7);
    // One of its dishes is asked for as the old group's
    at.hosts.heard = [];
    const dish = await at.answers.dish({ school: SCHOOL, dish: "pata", day: "2027-01-08" });
    expect(dish).toContain("Ingredients, as the kitchen gives them");
    expect(dish.match(/, in .*/g)).toEqual([", in Kasvislounas (Syksy, which this school had before)", ", in Lounas (Syksy, which this school had before)"]);
    expect(at.hosts.heard.map((h) => /"Name":"(\w+)"/.exec(h.body)?.[1])).toEqual(["Syksy", "Syksy"]);
    // The next question gets the same answer, from what's kept
    at.hosts.heard = [];
    expect(await at.answers.menu({ school: SCHOOL, from: "2027-01-07", to: "2027-01-15" })).toBe(text);
    expect(at.hosts.heard).toEqual([]);
    const no = (day: Day) => at.answers.dish({ school: SCHOOL, dish: "Zzz", day });
    expect(await no("2027-01-08")).toMatch(/^No dish matches "Zzz" on Fri 8 January\. That day has, for Syksy, which this school had before: Linssipata, /);
    // Days that only the new one has are told as always
    expect(await no("2027-01-11")).toMatch(/^No dish matches "Zzz" on Mon 11 January\. That day has: Linssipata, /);
    expect(await at.answers.dish({ school: SCHOOL, dish: "Linssipata", day: "2027-01-11" })).toMatch(/, in Kasvislounas( \(Uusi\))?\n/);
    expect(await at.answers.menu({ school: SCHOOL, when: "next_week" })).not.toMatch(/Syksy|Uusi|No menu/);
  });

  test("the next lunch can be the old group's, and the new one's days are its own", async () => {
    const at = await newTerm();
    at.hosts.cooked = (day, _, group) => (group === (day < "2027-01-12" ? "Syksy" : "Uusi") && !["2027-01-08", "2027-01-13"].includes(day) ? cooked(day) : undefined);
    const text = await at.answers.menu({ school: SCHOOL });
    expect(text).toMatch(/No menu is published for Fri 8 January\. [\s\S]*For Syksy, which this school had before:\n\nMonday 11 January 2027\n[\s\S]*\nFor Uusi, which this school has now:\nNo menu is published for Mon 11 January\. .* The next one is Tue 12 January\.\n/);
    expect(await at.answers.menu({ school: SCHOOL, from: "2027-01-07", to: "2027-01-15" })).toMatch(/For Uusi, which this school has now:\nNo menu is published for Thu 7 – Mon 11 January, Wed 13 January\. /);
    // Whoever asks for the old one's next lunch is told whose it is. For the new one it's another day
    expect(await at.answers.menu({ school: SCHOOL, from: "2027-01-07" })).toMatch(/For Uusi, which this school has now:\nNo menu is published for Thu 7 January\. .* The next one is Tue 12 January\.\n/);
    expect(await at.answers.menu({ school: SCHOOL, from: "2027-01-08" })).toMatch(/\nNo menu is published for Fri 8 January\. .* The next one is Mon 11 January\.\n/);
    const rest = await at.answers.menu({ school: SCHOOL, from: "2027-01-12", to: "2027-01-15" });
    expect(rest).toContain("No menu is published for Wed 13 January.");
    expect(rest).not.toMatch(/Syksy|Uusi/);
    // Nor when the school has no groups at all any more
    at.hosts.restaurants.vantaa.find((r) => r.UniqueCode === "EsimKO")!.groups = [];
    at.clock.at += LATER;
    expect(await at.answers.menu({ school: SCHOOL, from: "2027-01-08", to: "2027-01-12" })).toMatch(/For Uusi, which this school had before:\n\nTuesday 12[\s\S]*\nFor the school as it is now:\nNo menu is published for Fri 8 – Tue 12 January\. /);
  });

  test("the time is that of the older menu, when only the new group's was read again", async () => {
    const at = await newTerm();
    const { cooked: usual } = at.hosts;
    at.hosts.cooked = (day, where, group) => (group === "Uusi" ? undefined : usual(day, where, group));
    const menu = () => at.answers.menu({ school: SCHOOL, from: "2027-01-08", to: "2027-01-11" });
    expect(await menu()).toMatch(/Friday 8 January 2027[\s\S]*No menu is published for Fri 8 – Mon 11 January\. [\s\S]*, read 14:00/);
    // Nothing is kept for an hour, and a menu for three
    at.hosts.cooked = usual;
    at.clock.at += 1.5 * HOUR;
    at.hosts.heard = [];
    expect(await menu()).toMatch(/Friday 8 January 2027[\s\S]*Monday 11 January 2027[\s\S]*, read 14:00/);
    expect(at.hosts.asked).toEqual(["vantaa menus"]);
  });

  test("a group that the school had before is gone 15 days after it was read, also when the ones of now were read again", async () => {
    // This school's weekday for them is Tuesday
    const at = await program("2027-01-05T00:00:00+02:00");
    const start = at.clock.at;
    const place = at.hosts.restaurants.vantaa.find((r) => r.UniqueCode === "EsimKO")!;
    at.hosts.cooked = (day) => (day === "2027-01-22" ? undefined : cooked(day));
    place.groups = ["Syksy"];
    await at.answers.menu({ school: SCHOOL });
    place.groups = ["Uusi"];
    for (const day of [7, 14 - 1 / 1440]) {
      at.clock.at = start + day * 24 * HOUR;
      at.hosts.heard = [];
      await at.answers.menu({ school: SCHOOL, from: "2027-01-22" });
      expect(at.hosts.asked).toContain("vantaa groups");
    }
    at.clock.at = start + 15 * 24 * HOUR;
    // Something else is written
    await at.answers.menu({ school: "kauniainen:koulut" });
    expect(JSON.stringify(at.database.all("SELECT * FROM kept"))).not.toContain("Syksy");
  });

  test("no day is called unpublished when one of two failed, though which groups there are was read again", async () => {
    const at = await program(THURSDAY);
    const school = "espoo:Mallikoulujalukio";
    await at.answers.menu({ school });
    at.hosts.cooked = (day) => (day === "2027-01-12" ? undefined : cooked(day));
    at.hosts.instead = (h) => (h.body.includes('"Name":"Lukio"') ? { status: 500 } : undefined);
    at.clock.at += LATER;
    const text = await at.answers.menu({ school, when: "next_week" });
    expect(text).toMatch(/^NOT ALL: The menu for Lukio is missing: /);
    expect(text).toContain("Nothing was found for Tue 12 January, and it may be what couldn't be read.");
    expect(text).not.toContain("No menu is published");
  });

  test.each(EVERY)("a menu that took long to read isn't used for more than 3 hours after it was asked for (%s)", async (school) => {
    const at = await program(THURSDAY);
    at.hosts.instead = (h) => void (/RestaurantMeals|restaurant\/|poweresta/.test(h.host + h.path) && (at.clock.at += 19_000));
    const start = at.clock.at;
    await at.answers.menu({ school });
    at.hosts.heard = [];
    at.clock.at = start + 3 * HOUR - 1;
    await at.answers.menu({ school });
    expect(at.hosts.asked).toEqual([]);
    // Two groups are read one after the other
    at.clock.at = start + 3 * HOUR + 19_000 * (school.startsWith("espoo") ? 1 : 0);
    await at.answers.menu({ school });
    expect(at.hosts.asked.length).toBeGreaterThan(0);
  });

  test("a day that's over is looked for in the group that the school had then, without reading the groups again", async () => {
    const at = await newTerm();
    at.clock.at += 24 * HOUR;
    expect(await at.answers.menu({ school: SCHOOL, from: "2027-01-08", to: "2027-01-11" })).toContain("For Syksy, which this school had before:");
    at.clock.at += LATER;
    at.hosts.heard = [];
    const text = await at.answers.menu({ school: SCHOOL, from: "2027-01-07" });
    expect(text).toMatch(/For Syksy, which this school had before:\n\nThursday 7 January 2027\n[\s\S]*Linssipata/);
    expect(at.hosts.asked).toEqual(["vantaa menus", "vantaa menus"]);
  });

  test.each(["the same", undefined])("a group that has changed under the same id has a menu and ingredients of its own (%s)", async (id) => {
    const at = await program(THURSDAY);
    const place = at.hosts.restaurants.vantaa.find((r) => r.UniqueCode === "EsimKO")!;
    // The service itself tells them apart by more than that id
    at.hosts.instead = (h) => {
      if (/DinerGroups/.test(h.path)) return changed(at.hosts, h, (groups) => void (groups[0].DinerGroupId = id));
      return h.body.includes('"Name"') ? at.hosts.usual({ ...h, body: JSON.stringify({ ...(JSON.parse(h.body) as object), DinerGroupId: "one" }) }) : undefined;
    };
    place.groups = ["Syksy"];
    at.hosts.cooked = (day, _, group) => (day === "2027-01-07" ? [[group === "Syksy" ? FOODS.lentil : FOODS.fish]] : group === "Syksy" ? undefined : cooked(day));
    expect(await at.answers.dish({ school: SCHOOL, dish: "Linssipata", day: "2027-01-07" })).toContain("Ingredients, as the kitchen gives them");
    place.groups = ["Uusi"];
    // Within the three hours for which a menu is kept, the groups are read again
    at.clock.at += 2 * HOUR;
    at.kept.removeAll("school-groups");
    expect(await at.answers.menu({ school: SCHOOL, from: "2027-01-07" })).toMatch(/Kalapata/);
    expect(await at.answers.dish({ school: SCHOOL, dish: "Kalapata", day: "2027-01-07" })).toContain("Ingredients, as the kitchen gives them");
  });

  test("a group that the school had before is looked at for a week, and not for ever", async () => {
    const at = await newTerm();
    at.hosts.cooked = (day, _, group) => (day === (group === "Syksy" ? "2027-01-20" : "2027-01-19") ? undefined : cooked(day));
    await at.answers.menu({ school: SCHOOL, from: "2027-01-20" });
    const menu = () => at.answers.menu({ school: SCHOOL, from: "2027-01-19" });
    expect(await menu()).toContain("For Syksy, which this school had before:\n\nTuesday 19 January 2027\n");
    // Only for what the new one doesn't have
    expect((await at.answers.menu({ school: SCHOOL, from: "2027-01-18", to: "2027-01-20" })).match(/\w+ \d+ January 2027|For [A-Z]\w+/g)).toEqual(["For Syksy", "Tuesday 19 January 2027", "For Uusi", "Monday 18 January 2027", "Wednesday 20 January 2027"]);
    at.clock.at += 7 * 24 * HOUR - 1;
    expect(await menu()).toContain("Syksy");
    at.clock.at += 2;
    at.hosts.heard = [];
    const over = await menu();
    expect(over).toContain("No menu is published for Tue 19 January.");
    expect(over).not.toContain("Syksy");
    expect(at.hosts.heard.filter((h) => h.body.includes("Syksy"))).toEqual([]);
    // Nor is it kept, once the groups are read again
    at.clock.at += LATER;
    await menu();
    expect(JSON.stringify(at.database.all("SELECT * FROM kept"))).not.toContain("Syksy");
  });

  test("a group that the school had before, and that fails, is named, and is no trouble of the school's", async () => {
    const at = await newTerm();
    const friday = (language: "fi" | "sv") => at.answers.menu({ school: SCHOOL, from: "2027-01-08", to: "2027-01-11", language });
    expect(await friday("fi")).toContain("For Syksy");
    at.hosts.instead = (h) => (h.body.includes('"Name":"Syksy"') ? { status: 500 } : undefined);
    at.clock.at += LATER;
    for (const language of ["fi", "sv"] as const) {
      const text = await friday(language);
      expect(text).toMatch(/^NOT ALL: The menu that this school had before is missing: Vantaa's menu service answered with an error \(500\)\./);
      expect(text).toContain("Nothing was found for Fri 8 January, and it may be what couldn't be read.");
      expect(text).toContain("Monday 11 January 2027");
    }
    // One of two
    const two = await program(THURSDAY);
    const school = "espoo:Mallikoulujalukio";
    const place = two.hosts.restaurants.espoo.find((r) => r.UniqueCode === "Mallikoulujalukio")!;
    two.hosts.cooked = (day, _, group) => ((group === "Uusi") === day >= "2027-01-11" && day !== "2027-01-12" ? cooked(day) : undefined);
    await two.answers.menu({ school });
    place.groups = ["Uusi"];
    two.clock.at += LATER;
    two.hosts.instead = (h) => (h.body.includes('"Name":"Lukio"') ? { status: 500 } : undefined);
    expect(await two.answers.menu({ school, from: "2027-01-08", to: "2027-01-12" })).toMatch(/^NOT ALL: The menu for Lukio is missing: [\s\S]*\nFor Ylakoulu, which this school had before:\n\nFriday 8 [\s\S]*\nFor Uusi, which this school has now:\nNothing was found for Fri 8 January, Tue 12 January, [^\n]*\n\nMonday 11 /);
  });

  test("the old group's codes are explained by its own legend", async () => {
    const at = await newTerm();
    at.hosts.instead = (h) => {
      if (/DinerGroups/.test(h.path)) return changed(at.hosts, h, (groups) => void (groups[0].DietGroupId = "other"));
      return /Legends.*DietgroupId=other/.test(h.path) ? { body: JSON.stringify([{ Code2: "G", Name: "Another G" }]) } : undefined;
    };
    const text = await at.answers.menu({ school: SCHOOL, from: "2027-01-07", to: "2027-01-15" });
    expect(text).toMatch(/\nFor Syksy: In Vantaa's menus [^\n]*\nFor Uusi: In Vantaa's menus [^\n]*Another G/);
    expect(/\nFor Syksy: [^\n]*/.exec(text)![0]).not.toContain("Another G");
  });

  test.each([["Ylakoulu", undefined], ["Lukio", undefined], ["Ylakoulu", { status: 500 }], ["Lukio", { status: 500 }]] as const)("a group that's gone is out of the next answer, and the other stays (%s, %j)", async (gone, wrong) => {
    const at = await program(THURSDAY);
    const school = "espoo:Mallikoulujalukio";
    expect(await at.answers.menu({ school })).toContain("The same for Ylakoulu and Lukio.");
    at.hosts.restaurants.espoo.find((r) => r.UniqueCode === "Mallikoulujalukio")!.groups = ["Ylakoulu", "Lukio"].filter((name) => name !== gone);
    at.hosts.cooked = (day, _, group) => (group === gone ? undefined : cooked(day));
    at.hosts.instead = (h) => (/RestaurantMeals/.test(h.path) && h.body.includes(`"Name":"${gone}"`) ? wrong : undefined);
    at.clock.at += LATER;
    const text = await at.answers.menu({ school });
    expect(text).toContain("Kalapata");
    expect(text).not.toMatch(/No menu is published|Ylakoulu|Lukio|NOT ALL/);
  });

  test("are still known when it was a limit or a pause that kept the menu away", async () => {
    for (const [why, stop, ends] of [
      [/has been asked 60 times/, ({ kept }) => { while (kept.allow({ what: "asked cgi", most: HOSTS.cgi.most, ms: HOUR }).ok); }, HOUR],
      [/turned this server's request away/, ({ kept }) => kept.put("away cgi", { why: "Espoo's and Vantaa's menu service turned this server's request away." }, HOUR), HOUR],
    ] as [RegExp, (at: Awaited<ReturnType<typeof program>>) => void, number][]) {
      const at = await program(THURSDAY);
      await at.answers.menu({ school: SCHOOL });
      at.clock.at += LATER;
      stop(at);
      await expect(at.answers.menu({ school: SCHOOL })).rejects.toThrow(why);
      at.clock.at += ends;
      at.hosts.heard = [];
      expect(await at.answers.menu({ school: SCHOOL })).toContain("Linssipata");
      expect(at.hosts.asked).toEqual(["vantaa menus"]);
    }
  });

  test("a weekend's answer has the next lunch, also when the school's old group has none", async () => {
    const at = await program(THURSDAY);
    await at.answers.menu({ school: SCHOOL });
    regroup(at);
    at.clock.at += LATER;
    expect(await at.answers.menu({ school: SCHOOL, from: "2027-01-09" })).toContain("a weekend. The next one is Mon 11 January.");
  });

  test("of now aren't taken for a time that they weren't read for", async () => {
    const at = await program(THURSDAY);
    await at.answers.menu({ school: SCHOOL });
    at.hosts.restaurants.vantaa.find((r) => r.UniqueCode === "EsimKO")!.groups = ["Kevät"];
    at.hosts.cooked = (day, _, group) => (group === "Kevät" ? cooked(day) : undefined);
    expect(await at.answers.menu({ school: SCHOOL, from: "2027-02-08" })).toContain("Linssipata");
  });

  test("aren't asked for again when only a day that's over, or a weekend, has no menu", async () => {
    const at = await program("2027-01-13T08:00:00+02:00");
    at.hosts.cooked = (day) => (day < "2027-01-13" ? undefined : cooked(day));
    expect(await at.answers.menu({ school: SCHOOL, when: "this_week" })).toContain("Linssipata");
    at.clock.at += LATER;
    at.hosts.heard = [];
    expect(await at.answers.menu({ school: SCHOOL, when: "this_week" })).toContain("Linssipata");
    expect(at.hosts.asked).toEqual(["vantaa menus"]);
  });

  // docs/sources.md says so: nothing in the old group's menu shows that there's another
  test("a new group beside the old ones is there within a week", async () => {
    const at = await program(THURSDAY);
    await at.answers.menu({ school: SCHOOL });
    at.hosts.restaurants.vantaa.find((r) => r.UniqueCode === "EsimKO")!.groups.push("Uusi");
    let days = 0;
    while (!(await at.answers.menu({ school: SCHOOL })).includes("Uusi")) {
      at.clock.at += 24 * HOUR;
      days++;
    }
    expect(days).toBeGreaterThan(0);
    expect(days).toBeLessThanOrEqual(7);
  });

  test("that can't be asked for again are named, and no day is called empty then", async () => {
    const at = await program(THURSDAY);
    await at.answers.menu({ school: SCHOOL });
    at.hosts.cooked = (day) => (day === "2027-01-12" ? undefined : cooked(day));
    at.hosts.instead = (h) => (/DinerGroups/.test(h.path) ? { status: 500 } : undefined);
    at.clock.at += 25 * HOUR;
    const text = await at.answers.menu({ school: SCHOOL, when: "next_week" });
    expect(text).not.toContain("Which groups");
    expect(text).toMatch(/^NOT ALL: This school's groups are from Thu 7 January: Vantaa's menu service answered with an error \(500\)\. [\s\S]*Linssipata/);
    expect(text).toContain("Nothing was found for Tue 12 January, and it may be what couldn't be read.");
    // Nor does the next one lose the menu, though the service rests
    const asked = at.hosts.heard.length;
    expect(await at.answers.menu({ school: SCHOOL, when: "next_week" })).toBe(text);
    expect(at.hosts.heard).toHaveLength(asked);
    // Without any menu there's only the failure
    at.hosts.cooked = () => undefined;
    at.clock.at += LATER;
    await expect(at.answers.menu({ school: SCHOOL, when: "next_week" })).rejects.toThrow(/answered with an error \(500\)/);
  });

  test.each([["an error", { status: 500 }], ["another error", { status: 400 }]] as const)("are asked for again at once after %s for the old ones, which says nothing about the school or the kitchen", async (_, wrong) => {
    const at = await program(THURSDAY);
    const schools = [SCHOOL, "vantaa:EsimAKO", "vantaa:ItaHakkilaKO"];
    for (const school of schools) await at.answers.menu({ school });
    // As at the start of a term: all schools have new ones
    for (const place of at.hosts.restaurants.vantaa) place.groups = ["Uusi"];
    at.hosts.instead = (h) => (/RestaurantMeals/.test(h.path) && !h.body.includes("Uusi") ? wrong : undefined);
    at.clock.at += LATER;
    at.hosts.heard = [];
    for (const school of schools) expect(await at.answers.menu({ school })).toMatch(/^[^N][\s\S]*Linssipata/);
    expect(at.hosts.asked).toEqual(schools.flatMap(() => ["vantaa menus", "vantaa groups", "vantaa menus"]));
  });

  // Each silence is 20 seconds for everybody in the queue, whatever it was asked with
  test("don't excuse silence: two schools' closes the kitchen, and the others don't wait for their own", async () => {
    const at = await program(THURSDAY);
    const schools = [SCHOOL, "vantaa:EsimAKO", "vantaa:ItaHakkilaKO", "vantaa:MalliL"];
    for (const school of schools) await at.answers.menu({ school });
    at.hosts.instead = () => ((at.clock.at += 20_000), "hang up" as const);
    at.clock.at += LATER;
    at.hosts.heard = [];
    const start = at.clock.at;
    const said = await Promise.all(schools.map((school) => at.answers.menu({ school }).catch((err: Error) => err.message)));
    for (const text of said) expect(text).toMatch(/^Vantaa's menu service didn't answer\./);
    expect(at.hosts.asked).toEqual(["vantaa menus", "vantaa menus"]);
    expect(at.clock.at - start).toBe(40_000);
  });

  test("aren't asked for either when the school's menu met silence, and are the school's trouble alone", async () => {
    const at = await program(THURSDAY);
    for (const school of [SCHOOL, "vantaa:EsimAKO"]) await at.answers.menu({ school });
    const { Id } = at.hosts.restaurants.vantaa.find((r) => r.UniqueCode === "EsimKO")!;
    at.hosts.instead = (h) => (h.path.includes(Id) ? "hang up" : undefined);
    at.clock.at += LATER;
    at.hosts.heard = [];
    for (const when of ["next", "next_week"] as const) await expect(at.answers.menu({ school: SCHOOL, when })).rejects.toThrow(/didn't answer/);
    await expect(at.answers.menu({ school: SCHOOL, from: "2027-02-08" })).rejects.toThrow(/didn't answer/);
    expect(at.hosts.asked).toEqual(["vantaa menus"]);
    expect(await at.answers.menu({ school: "vantaa:EsimAKO" })).toContain("Linssipata");
  });

  test("that fail with the old ones, and can't be read again either, are this school's trouble, and nothing is asked for twice", async () => {
    const at = await program(THURSDAY);
    for (const school of [SCHOOL, "vantaa:EsimAKO"]) await at.answers.menu({ school });
    const { Id } = at.hosts.restaurants.vantaa.find((r) => r.UniqueCode === "EsimKO")!;
    at.hosts.instead = (h) => (h.path.includes(Id) ? { status: 500 } : undefined);
    at.clock.at += LATER;
    at.hosts.heard = [];
    for (let i = 0; i < 2; i++) await expect(at.answers.menu({ school: SCHOOL })).rejects.toThrow(/answered with an error \(500\)/);
    expect(at.hosts.asked).toEqual(["vantaa menus", "vantaa groups"]);
    expect(await at.answers.menu({ school: "vantaa:EsimAKO" })).toContain("Linssipata");
  });

  test("one of two that fails is named, and doesn't take the other one's menu away", async () => {
    const at = await program(THURSDAY);
    const school = "espoo:Mallikoulujalukio";
    await at.answers.menu({ school });
    at.hosts.instead = (h) => (/RestaurantMeals/.test(h.path) && h.body.includes('"Name":"Ylakoulu"') ? { status: 500 } : undefined);
    at.clock.at += LATER;
    at.hosts.heard = [];
    const text = await at.answers.menu({ school });
    expect(text).toMatch(/^NOT ALL: The menu for Ylakoulu is missing: [\s\S]*Kalapata/);
    expect(text.match(/answered with an error/g)).toHaveLength(1);
    expect(at.hosts.asked).toEqual(["espoo menus", "espoo groups", "espoo menus"]);
    at.hosts.instead = () => undefined;
    at.clock.at += 2 * 60_000;
    at.hosts.heard = [];
    expect(await at.answers.menu({ school })).toContain("The same for Ylakoulu and Lukio.");
    expect(at.hosts.asked).toEqual(["espoo menus"]);
  });

  test("no day is called unpublished when one of two failed, and which groups there are couldn't be read again", async () => {
    const at = await program(THURSDAY);
    const school = "espoo:Mallikoulujalukio";
    await at.answers.menu({ school });
    at.hosts.cooked = (day) => (day === "2027-01-12" ? undefined : cooked(day));
    at.hosts.instead = (h) => (/DinerGroups/.test(h.path) || h.body.includes('"Name":"Lukio"') ? { status: 500 } : undefined);
    at.clock.at += LATER;
    const text = await at.answers.menu({ school, when: "next_week" });
    expect(text).toMatch(/^NOT ALL: The menu for Lukio is missing: /);
    expect(text).toContain("Nothing was found for Tue 12 January, and it may be what couldn't be read.");
    expect(text).not.toContain("No menu is published");
  });

  // This school's weekday for them is Tuesday
  const [MONDAY_NIGHT, TUESDAY] = ["2027-01-11T23:20:00+02:00", "2027-01-12T00:20:00+02:00"].map((time) => Date.parse(time)) as [number, number];

  test.each([
    ["an error", { status: 500 }, "answered with an error \\(500\\)"],
    ["silence", "hang up", "didn't answer"],
  ] as const)("that can't be read again on the school's own weekday are used a day longer, and it's said when they're from (%s)", async (_, wrong, why) => {
    const at = await program(THURSDAY);
    await at.answers.menu({ school: SCHOOL });
    at.clock.at = MONDAY_NIGHT;
    expect(await at.answers.menu({ school: SCHOOL, when: "tomorrow" })).toContain("Linssipata");
    at.clock.at = TUESDAY;
    at.hosts.instead = (h) => (/DinerGroups/.test(h.path) ? wrong : undefined);
    at.hosts.heard = [];
    const text = await at.answers.menu({ school: SCHOOL });
    expect(at.hosts.asked).toEqual(["vantaa groups"]);
    expect(text).toMatch(new RegExp(`^NOT ALL: This school's groups are from Thu 7 January: Vantaa's menu service ${why}\\. It's asked again after 00:22\\.\\n`));
    expect(text).toContain("Linssipata");
    expect(text).not.toMatch(/Which groups|No menu is published/);

    // A menu that's read again goes on with them after an error. After silence nothing more is asked about the school
    at.clock.at += LATER;
    at.hosts.heard = [];
    const later = await at.answers.menu({ school: SCHOOL }).catch((err: Error) => err.message);
    expect([at.hosts.asked, later.includes("Linssipata")]).toEqual(wrong === "hang up" ? [["vantaa groups"], false] : [["vantaa groups", "vantaa menus"], true]);
    // Longer than that they aren't used
    at.clock.at += 4 * 24 * HOUR;
    await expect(at.answers.menu({ school: SCHOOL, from: "2027-01-18" })).rejects.toThrow(new RegExp(why));
  });

  test("that were read early on that weekday are still used a week later, all day", async () => {
    const at = await program("2027-01-05T00:01:00+02:00");
    await at.answers.menu({ school: SCHOOL });
    at.hosts.instead = (h) => (/DinerGroups/.test(h.path) ? { status: 500 } : undefined);
    at.clock.at = Date.parse("2027-01-12T23:50:00+02:00");
    expect(await at.answers.menu({ school: SCHOOL })).toMatch(/^NOT ALL: This school's groups are from Tue 5 January: [\s\S]*Linssipata/);
  });

  test("say when they were read, when that's more than a day ago", async () => {
    const at = await program("2027-01-13T08:00:00+02:00");
    const said = /\nWhich groups this school has was read on Wed 13 January\.$/;
    await at.answers.menu({ school: SCHOOL });
    for (const [later, is] of [[23 * HOUR, false], [2 * HOUR, true]] as const) {
      at.clock.at += later;
      for (const text of [await at.answers.menu({ school: SCHOOL }), await at.answers.dish({ school: SCHOOL, dish: "pata" })]) expect(said.test(text)).toBe(is);
    }
  });

  test("a menu that's there is told, also when another group's and the groups can't be asked for", async () => {
    const at = await program(THURSDAY);
    const school = "espoo:Mallikoulujalukio";
    await at.answers.menu({ school });
    at.clock.at += LATER;
    // The last request of the hour is for the first group
    for (let i = 0; i < HOSTS.cgi.most - 1; i++) at.kept.allow({ what: "asked cgi", most: HOSTS.cgi.most, ms: HOUR });
    const text = await at.answers.menu({ school });
    expect(text).toMatch(/^NOT ALL: The menu for Lukio is missing: [\s\S]*Kalapata/);
    expect(text.match(/has been asked 60 times/g)).toHaveLength(1);
  });

  test("that the version before has kept aren't misread", async () => {
    const { answers, kept, clock, hosts } = await program(THURSDAY);
    await answers.schools({ city: "Vantaa" });
    // An array, under the name that they had
    kept.put(`groups ${SCHOOL} 2027-01-04`, [{ Name: "Vanha", DietGroupId: "diets" }], 3 * HOUR);
    clock.at += 60_000;
    expect(await answers.menu({ school: SCHOOL })).toContain("Linssipata");
    expect(hosts.asked).toContain("vantaa groups");
  });
});

describe("a failure is never a day without lunch", () => {
  const FAILS: [string, (h: Heard) => ReturnType<Awaited<ReturnType<typeof program>>["hosts"]["instead"]>, RegExp][] = [
    ["an error", () => ({ status: 503 }), /answered with an error \(503\)/],
    ["a no", () => ({ status: 403 }), /turned this server's request away.*after 11:00/],
    ["too many", () => ({ status: 429, headers: { "Retry-After": "1800" } }), /turned this server's request away.*after 10:30/],
    ["a page for people", () => ({ body: "<!DOCTYPE html><title>Huolto</title>" }), /in a form that this server doesn't know/],
    ["half an answer", () => ({ body: '[{"Date": "2027-01-' }), /in a form that this server doesn't know/],
    ["another form", () => ({ body: '{"Message":"An error has occurred."}' }), /in a form that this server doesn't know/],
    ["silence", () => "hang up", /didn't answer/],
    ["a way to elsewhere", () => ({ status: 302, headers: { Location: "https://example.com/" } }), /answered with an error \(302\)/],
  ];
  test.each(FAILS)("%s, from every kitchen", async (_, answer, why) => {
    for (const school of EVERY) {
      const { answers, hosts } = await program(THURSDAY);
      const said = (run: () => Promise<string>) => run().then((t) => t, (e: Error) => e.message);
      hosts.instead = (h) => (/GetPageInfo|\/restaurants$/.test(h.path) ? undefined : answer(h));
      const text = await said(() => answers.menu({ school }));
      expect(text, school).toMatch(why);
      expect(text).not.toMatch(/No menu|holiday|No school lunch/);
      // It's left alone for a while
      const asked = hosts.heard.length;
      expect(await said(() => answers.menu({ school }))).toMatch(why);
      expect(hosts.heard).toHaveLength(asked);
    }
  });

  test("one school's error, or a legend's, leaves the others alone, and it's still asked for only once in a while", async () => {
    const { answers, hosts } = await program(THURSDAY);
    const [one, two] = hosts.restaurants.vantaa;
    for (const [school, other, path] of [["vantaa:EsimAKO", "vantaa:EsimKO", one!.Id], [PALMIA_ONE, "palmia:00000003-0000-4000-8000-000000000000", PALMIA_ONE.slice(7)]] as const) {
      hosts.instead = (h) => (h.path.includes(path) ? { status: 404 } : undefined);
      await expect(answers.menu({ school })).rejects.toThrow(/answered with an error \(404\)/);
      const asked = hosts.heard.length;
      await expect(answers.menu({ school })).rejects.toThrow(/answered with an error \(404\)/);
      expect(hosts.heard).toHaveLength(asked);
      expect(await answers.menu({ school: other })).toContain("Linssipata");
    }
    expect(two!.UniqueCode).toBe("EsimKO");
    for (const wrong of [{ status: 500 }, "hang up" as const]) {
      const legends = await program(THURSDAY);
      legends.hosts.instead = (h) => (/Legends|Nutrients/.test(h.path) ? wrong : undefined);
      for (const school of ["vantaa:EsimAKO", "vantaa:EsimKO", "vantaa:MalliL"]) expect(await legends.answers.menu({ school })).toMatch(/Linssipata[\s\S]*couldn't be looked up/);
      expect(legends.hosts.asked.filter((a) => a === "vantaa codes")).toHaveLength(1);
      await expect(legends.answers.dish({ school: "vantaa:EsimKO", dish: "Linssipata" })).rejects.toThrow(/Vantaa's menu service/);
      expect(await legends.answers.menu({ school: "vantaa:ItaHakkilaKO" })).toContain("Linssipata");
    }
  });

  test("errors about two schools' ingredients say nothing about a third one's", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.instead = (h) => (/Nutrients/.test(h.path) ? { status: 500 } : undefined);
    for (const school of ["vantaa:EsimAKO", "vantaa:EsimKO"]) await expect(answers.dish({ school, dish: "Linssipata" })).rejects.toThrow(/answered with an error/);
    hosts.instead = () => undefined;
    expect(await answers.dish({ school: "vantaa:MalliL", dish: "Linssipata" })).toContain("Ingredients, as the kitchen gives them");
  });

  test("two silences about codes and ingredients let those rest, for every school, and the menus go on", async () => {
    const { answers, hosts, clock } = await program(THURSDAY);
    const schools = ["vantaa:EsimAKO", "vantaa:EsimKO", "vantaa:MalliL", "vantaa:ItaHakkilaKO"];
    for (const place of hosts.restaurants.vantaa) place.groups = [`Own ${place.UniqueCode}`];
    hosts.instead = (h) => (/DinerGroups/.test(h.path) ? changed(hosts, h, (groups) => void (groups[0].DietGroupId = groups[0].Name)) : /Legends|Nutrients/.test(h.path) ? "hang up" : undefined);
    for (const school of schools) expect(await answers.menu({ school })).toMatch(/^[^N][\s\S]*Linssipata[\s\S]*What the codes mean couldn't be looked up: Vantaa's menu service didn't answer\./);
    for (const school of schools) await expect(answers.dish({ school, dish: "Linssipata" })).rejects.toThrow(/didn't answer/);
    const extras = () => hosts.asked.filter((what) => /codes|ingredients/.test(what)).length;
    expect(extras()).toBe(2);
    // Espoo has its own, and Vantaa's are asked for again later
    hosts.instead = () => undefined;
    expect(await answers.menu({ school: "espoo:Mallikoulujalukio" })).toContain("In Espoo's menus a code");
    clock.at += 2 * 60_000;
    expect(await answers.dish({ school: schools[0]!, dish: "Linssipata" })).toContain("Ingredients, as the kitchen gives them");
  });

  test.each([
    ["an error", { status: 503 }, /answered with an error \(503\)/],
    ["silence", "hang up", /didn't answer/],
  ] as const)("%s for one school is only that school's, and for a second one the whole kitchen's", async (_, wrong, why) => {
    for (const [first, second, third] of [["vantaa:EsimAKO", "vantaa:EsimKO", "vantaa:ItaHakkilaKO"], [1, 2, 3].map((n) => `palmia:0000000${n}-0000-4000-8000-000000000000`)] as [string, string, string][]) {
      const { answers, hosts, clock } = await program(THURSDAY);
      const path = (id: string) => hosts.restaurants.vantaa.find((r) => `vantaa:${r.UniqueCode}` === id)?.Id ?? id.slice(7);
      const broken = [path(first)];
      hosts.instead = (h) => (broken.some((id) => h.path.includes(id)) ? wrong : undefined);
      await expect(answers.menu({ school: first })).rejects.toThrow(why);
      let asked = hosts.heard.length;
      // It's left alone for a while, also for other days and dishes, or its trouble in two weeks would look like two
      for (const when of ["next", "next_week"] as const) await expect(answers.menu({ school: first, when })).rejects.toThrow(why);
      await expect(answers.dish({ school: first, dish: "Linssipata", day: "2027-02-08" }).then((text) => Promise.reject(new Error(first.startsWith("palmia") ? "didn't answer answered with an error (503)" : text)))).rejects.toThrow(why);
      expect(hosts.heard).toHaveLength(asked);
      expect(await answers.menu({ school: second })).toContain("Linssipata");

      // Almost two minutes later
      clock.at += 2 * 60_000 - 1;
      broken.push(path(third));
      await expect(answers.menu({ school: third })).rejects.toThrow(why);
      asked = hosts.heard.length;
      // What's kept is still told, and nothing else is asked for
      expect(await answers.menu({ school: second })).toContain("Linssipata");
      await expect(answers.menu({ school: second, language: "sv", from: "2027-02-08" }).then((text) => Promise.reject(new Error(first.startsWith("palmia") ? "didn't answer answered with an error (503)" : text)))).rejects.toThrow(why);
      expect(hosts.heard).toHaveLength(asked);
      clock.at += 2 * 60_000;
      broken.length = 0;
      for (const school of [first, third]) expect(await answers.menu({ school })).toContain("Linssipata");
    }
  });

  test("two schools' errors that are far apart are no trouble of the kitchen's", async () => {
    const { answers, hosts, clock } = await program(THURSDAY);
    hosts.instead = (h) => (hosts.restaurants.vantaa.slice(0, 2).some((r) => h.path.includes(r.Id)) ? { status: 500 } : undefined);
    for (const school of ["vantaa:EsimAKO", "vantaa:EsimKO"]) {
      clock.at += 2 * 60_000;
      await expect(answers.menu({ school })).rejects.toThrow(/500/);
    }
    expect(await answers.menu({ school: "vantaa:ItaHakkilaKO" })).toContain("Linssipata");
  });

  test("Kauniainen: an answer that says it didn't succeed is a failure, not an empty menu", async () => {
    for (const wrong of ["allSuccessful", "tenantFound"]) {
      const { answers, hosts } = await program(THURSDAY);
      hosts.instead = (h) => changed(hosts, h, (days) => days.forEach((d: any) => Object.assign(d, { data: null, [wrong]: false })));
      await expect(answers.menu({ school: "kauniainen:koulut" })).rejects.toThrow(/in a form that this server doesn't know/);
    }
  });

  test("a no is kept as long as the host asks, also as a date, and a day at most", () => {
    const now = Date.parse(THURSDAY);
    const pause = (status: number, after?: string) => pauseOf({ status, headers: after === undefined ? {} : { "retry-after": after }, body: "" }, now);
    expect(pause(429)).toBe(HOUR / 4);
    expect(pause(429, "1")).toBe(HOUR / 4);
    expect(pause(429, "7200")).toBe(2 * HOUR);
    expect(pause(429, new Date(now + 3 * HOUR).toUTCString())).toBe(3 * HOUR);
    expect(pause(403, "soon")).toBe(HOUR);
    for (const long of ["9999999", new Date(now + 90 * 24 * HOUR).toUTCString()]) expect(pause(403, long)).toBe(24 * HOUR);
    expect(pause(500, "7200")).toBeUndefined();
  });

  test("400 from Kauniainen inside its window is a failure, not a menu that isn't published", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.instead = () => ({ status: 400, body: "" });
    await expect(answers.menu({ school: "kauniainen:koulut" })).rejects.toThrow(/answered with an error \(400\)/);
  });

  test("a Palmia page that's built in another way is a failure, and an empty week isn't", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.instead = (h) => (h.path.includes("/restaurant/") ? { body: JSON.stringify([{ modified: "2027-01-07 02:01:01", menu_html: "<div class='menu'>Kalapata</div>" }]) } : undefined);
    await expect(answers.menu({ school: PALMIA_ONE })).rejects.toThrow(/in a form that this server doesn't know/);
    // One of its six parts has another name: neither an empty week, nor a part of the one before it
    for (const language of ["fi", "sv"] as const) {
      const part = await program(THURSDAY);
      part.hosts.instead = (h) => (h.path.includes("/restaurant/") ? changed(part.hosts, h, ([one]) => void (one.menu_html = one.menu_html.replaceAll("aromi-this-week aromi-menu-language-sv", "changed"))) : undefined);
      await expect(part.answers.menu({ school: PALMIA_ONE, language })).rejects.toThrow(/in a form that this server doesn't know/);
    }
    const empty = await program(THURSDAY);
    empty.hosts.cooked = () => undefined;
    expect(await empty.answers.menu({ school: PALMIA_ONE })).toContain("No menu is published");
  });

  test("Espoo and Vantaa share a service: a no to one leaves both alone, and Helsinki goes on", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.instead = (h) => (h.host === CGI && /RestaurantMeals/.test(h.path) ? { status: 429 } : undefined);
    await expect(answers.menu({ school: "espoo:Keksittykoulu" })).rejects.toThrow(/Espoo's and Vantaa's menu service turned/);
    const asked = hosts.heard.length;
    await expect(answers.menu({ school: "vantaa:EsimKO" })).rejects.toThrow(/Espoo's and Vantaa's menu service turned/);
    expect(hosts.heard).toHaveLength(asked);
    expect(await answers.menu({ school: "helsinki:Esim001" })).toContain("Linssipata");
  });

  test("a host is asked so often an hour at most, over any stretch of time, and is asked again after it", async () => {
    const { hosts, clock, kept } = await program(THURSDAY);
    const asked: number[] = [];
    hosts.instead = () => (asked.push(clock.at), undefined);
    const gate = new Gate(kept, send, (_, run) => run());
    const said: string[] = [];
    for (let i = 0; i < 200; i++) {
      said.push(await gate.ask({ ...HOSTS.mealdoo, host: HOSTS.mealdoo }, `https://${MEALDOO}/publicmenu/dates/kauniainen/koulut/?menu=koulu&dates=2027-01-08`, () => "yes").catch((e: Error) => e.message));
      clock.at += 60_000;
    }
    expect(Math.max(...asked.map((at) => asked.filter((other) => other > at - HOUR && other <= at).length))).toBe(30);
    expect(asked.length).toBeGreaterThan(90);
    expect(said[30]).toBe("Kauniainen's menu service has been asked 30 times in the last hour, the most this server does. It can go on after 11:00.");
  });

  test("Espoo's trouble doesn't take Vantaa's schools away: only a no is for both", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.instead = (h) => (h.path.startsWith("/Espoo") ? { status: 500 } : undefined);
    expect(await answers.schools({ name: "Ylästö" })).toMatch(/^NOT ALL: Espoo's menu service answered with an error \(500\)[\s\S]*2 schools match/);
  });
});

// An assistant gives up after about a minute
describe("a question that takes long", () => {
  /** Through the server, as an assistant asks. Each answer of a service takes `ms` */
  const slow = async (ms: number) => {
    const at = await program(THURSDAY);
    at.hosts.instead = () => void (at.clock.at += ms);
    return { ...at, ask: asking(() => createServer(at.answers, at.recipes)) };
  };

  test("tells what it has read by then, names the rest, and the next one goes on from there", async () => {
    const { ask, hosts } = await slow(10_000);
    const school = "espoo:Mallikoulujalukio";
    const text = await ask("menu", { school });
    expect(text).toMatch(/^NOT ALL: The menu for Lukio is missing: Espoo's and Vantaa's menu service wasn't asked, because the answers before took too long\. Ask again in a minute\.\n[\s\S]*Kalapata/);
    expect(hosts.asked).toEqual(["espoo list", "espoo groups", "espoo menus"]);
    hosts.heard = [];
    expect(await ask("menu", { school })).toMatch(/^[^N][\s\S]*The same for Ylakoulu and Lukio\.[\s\S]*In Espoo's menus a code/);
    expect(hosts.asked).toEqual(["espoo menus", "espoo codes"]);
  });

  test.each([
    ["schools", {}],
    ["menu", { school: "Mallikoulu" }],
    ["dish", { school: "vantaa:EsimKO", dish: "Linssipata" }],
    ["recipe", { dish: "Myllykeitto" }],
  ] as const)("lunch_%s: no service is asked any more after 25 seconds", async (tool, args) => {
    const { ask, hosts, clock } = await slow(12_600);
    const start = clock.at;
    await ask(tool, args);
    expect(hosts.heard.length).toBeGreaterThan(1);
    expect(clock.at - start).toBeLessThanOrEqual(45_000);
  });

  test.each([
    [8, 9_000, 8_000],
    [3, 19_900, 8_000],
    [20, 19_900, 3_000],
  ])("ends within 45 seconds: %i callers, answers after %i ms, and one caller every %i ms", async (callers, ms, every) => {
    vi.useFakeTimers({ now: Date.parse(THURSDAY) });
    later(() => vi.useRealTimers());
    const hosts = new FakeHosts(Date.now);
    hosts.restaurants.vantaa.push(...Array.from({ length: callers }, (_, i) => ({ Id: `id-${i}`, UniqueCode: `Many${i}`, Name: `Keksitty koulu ${i}`, type: "Alakoulut", groups: ["A", "B", "C"] })));
    let takes = 0;
    const slowly: Send = async (url, _, body, accept) => {
      if (takes) await new Promise((r) => setTimeout(r, takes));
      const { host, pathname, search } = new URL(url);
      const { status = 200, body: text = "" } = hosts.usual({ method: body === undefined ? "GET" : "POST", host, path: pathname + search, headers: { accept }, body: body ?? "" });
      return { status, headers: {}, body: text };
    };
    const answers = new Answers(sourcesOver(new Gate(memory(Date.now).kept, slowly, turns())));
    await answers.schools({ city: "Vantaa" });
    takes = ms;
    const took = Array.from({ length: callers }, async (_, i) => {
      await new Promise((r) => setTimeout(r, i * every));
      const start = Date.now();
      const said = await oneQuestion(() => answers.menu({ school: `vantaa:Many${i}` })).catch((err: Error) => err.message);
      expect(said).toMatch(/wasn't asked, because the answers before took too long|Linssipata/);
      return Date.now() - start;
    });
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(Math.max(...(await Promise.all(took)))).toBeLessThanOrEqual(45_000);
  });

  /** Questions at one kitchen whose answers take 19 seconds, each for something, and then for more. `after` is when it comes */
  const waiting = async (questions: { name: string; after?: number }[], silent = false) => {
    vi.useFakeTimers({ now: Date.parse(THURSDAY) });
    later(() => vi.useRealTimers());
    const heard: string[] = [];
    const slowly: Send = async (url) => {
      heard.push(url);
      await new Promise((r) => setTimeout(r, 19_000));
      if (silent) throw new NoAnswer();
      return { status: 200, headers: {}, body: `"${url}"` };
    };
    const gate = new Gate(memory(Date.now).kept, slowly, turns());
    const kitchen = { ...HOSTS.mealdoo, host: HOSTS.mealdoo };
    const start = Date.now();
    const keep = (name: string) => gate.keep(kitchen, name, () => gate.ask(kitchen, name, String), () => HOUR).catch((err: Error) => err.message);
    const all = Promise.all(questions.map(async ({ name, after = 0 }) => {
      await new Promise((r) => setTimeout(r, after));
      return oneQuestion(async () => ({ first: await keep(name), at: Date.now() - start, more: await keep(`${name} more`), end: Date.now() - start }));
    }));
    await vi.advanceTimersByTimeAsync(40_000);
    // On Cloudflare one that's left keeps the object awake, which the free plan counts
    const timers = vi.getTimerCount();
    await vi.advanceTimersByTimeAsync(HOUR);
    return { all: await all, heard, timers };
  };

  test("gets what another one has asked for meanwhile, also after 25 seconds, and then doesn't queue for more", async () => {
    const { all, heard } = await waiting([{ name: "one" }, { name: "two" }, { name: "two" }, { name: "three", after: 30_000 }]);
    expect(all.slice(1, 3)).toEqual(Array(2).fill({ first: "two", at: 38_000, more: expect.stringContaining("wasn't asked"), end: 38_000 }));
    expect(heard).toEqual(["one", "two", "three"]);
  });

  test("says that the kitchen doesn't answer, when that's why it took long", async () => {
    const { all, heard, timers } = await waiting([{ name: "one" }, { name: "two" }], true);
    for (const { first, more } of all) for (const said of [first, more]) expect(said).toMatch(/^Kauniainen's menu service didn't answer\. It's asked again after /);
    expect(heard).toEqual(["one", "two"]);
    expect(timers).toBe(0);
  });

  test("waiting for a turn counts from its start, whatever is asked for first", async () => {
    const { gate, clock, hosts } = await program(THURSDAY);
    hosts.instead = () => void (clock.at += PATIENCE);
    const kitchen = { ...HOSTS.mealdoo, host: HOSTS.mealdoo };
    const ask = (day: Day) => () => gate.ask(kitchen, `https://${MEALDOO}/publicmenu/dates/kauniainen/koulut/?menu=koulu&dates=${day}`, () => "read");
    const [first, ...others] = await Promise.allSettled([
      oneQuestion(() => gate.keep(kitchen, "one", ask("2027-01-07"), () => HOUR)),
      oneQuestion(() => gate.keep(kitchen, "two", ask("2027-01-08"), () => HOUR)),
      oneQuestion(() => gate.list(kitchen, "three", ask("2027-01-11"))),
    ]);
    expect(first).toEqual({ status: "fulfilled", value: "read" });
    for (const other of others) expect(other).toMatchObject({ status: "rejected", reason: { message: expect.stringContaining("wasn't asked") } });
    expect(hosts.heard).toHaveLength(1);
  });

  test("one that has waited too long for its turn doesn't ask, and says so", async () => {
    const { ask, hosts } = await slow(9_000);
    const schools = ["vantaa:EsimAKO", "vantaa:EsimKO", "vantaa:MalliL", "vantaa:ItaHakkilaKO"];
    const said = await Promise.all(schools.map((school) => ask("menu", { school })));
    expect(said.at(-1)).toBe("Espoo's and Vantaa's menu service wasn't asked, because the answers before took too long. Ask again in a minute.");
    expect(hosts.heard.length).toBeLessThanOrEqual(5);
  });
});

describe("finding a school", () => {
  test("all lists together: buildings, kitchens, levels, and those that aren't here", async () => {
    const { answers } = await program(THURSDAY);
    const text = await answers.schools({ name: "Munkkivuori" });
    expect(text).toContain("- Munkkivuoren ala-asteen koulu (Raumantie 2, 00350 Helsinki) · Helsinki, Palmia · palmia:00000002-0000-4000-8000-000000000000");
    expect(text).toMatch(/Not in this server: Munkkivuoren ala-aste \(Laajalahdentie\), Helsinki\. Compass Group cooks there: https:\/\/www\.compass-group\.fi/);
    expect(await answers.schools({ name: "Ylästö" })).toMatch(/2 schools match[\s\S]*lower classes[^\n]*vantaa:EsimAKO[\s\S]*upper classes[^\n]*vantaa:EsimKO/);
  });

  test("day care and other places aren't offered", async () => {
    const { answers } = await program(THURSDAY);
    for (const name of ["Kannelmäki", "Mallikylä", "Mallin", "Keksityn"]) expect(await answers.schools({ name })).not.toMatch(/päiväkoti|hoivakoti/i);
    expect(await answers.schools({ name: "Kannelmäki" })).toContain("Kannelmäen peruskoulu, Kannel");
  });

  test("a menu by name only when it's sure, and otherwise the choice, whose ids work", async () => {
    const { answers } = await program(THURSDAY);
    expect(await answers.menu({ school: "Mattlidens skola" })).toMatch(/^Mattlidens skola, Espoo\./);
    // The last two are the whole name of one of them, and another building has all of its words
    for (const name of ["Ressu", "Munkkivuori", "Ylästön koulu", "Ressun lukio", "Munkkivuoren ala-asteen koulu"]) {
      const choice = await answers.menu({ school: name });
      expect(choice).toMatch(/^Which school\?/);
      expect(choice).not.toContain("Linssipata");
    }
    const ids = [...(await answers.menu({ school: "Ressu" })).matchAll(/· (helsinki:\w+)$/gm)].map((m) => m[1]!);
    expect(ids).toHaveLength(3);
    for (const school of ids) expect(await answers.menu({ school })).toContain("Linssipata");
  });

  test("one whose kitchen isn't here says so, one that nobody knows too, and an id that's gone", async () => {
    const { answers } = await program(THURSDAY);
    expect(await answers.menu({ school: "Hiidenkiven peruskoulu" })).toMatch(/Hiidenkiven peruskoulu.*Compass Group cooks there.*this server doesn't have its menus.*https:/s);
    expect(await answers.menu({ school: "Olemattoman koulu" })).toMatch(/No school matches "Olemattoman koulu".*another kitchen may cook there/s);
    await expect(answers.menu({ school: "espoo:poistettu" })).rejects.toThrow("That school isn't in Espoo's list any more. Look for it again by its name.");
    for (const school of ["../x", "palmia:../../users", "helsinki:", "tampere:1"]) await expect(answers.menu({ school }).then((t) => Promise.reject(new Error(t)))).rejects.toThrow(/isn't in|No school matches/);
  });

  test("lists that aren't whole are named, also when a name is taken as sure", async () => {
    const { answers, hosts, clock } = await program(THURSDAY);
    hosts.instead = (h) => (/Vantaa.*GetPageInfo/.test(h.path) ? changed(hosts, h, (info) => info.Restaurants.push({ Id: 5, Name: "Mattlidens skola" }, { Id: "x", Name: " " })) : undefined);
    const lost = "NOT ALL: 2 of the places in Vantaa's list couldn't be read.";
    expect(await answers.schools({ name: "Ylästö" })).toContain(lost);
    for (const text of [await answers.menu({ school: "Mattlidens skola" }), await answers.dish({ school: "Mattlidens skola", dish: "Linssipata" }), await answers.menu({ school: "Hiidenkiven peruskoulu" })]) expect(text.startsWith(lost)).toBe(true);
    clock.at += 25 * HOUR;
    hosts.instead = (h) => (/GetPageInfo/.test(h.path) && h.path.startsWith("/Vantaa") ? { status: 500 } : undefined);
    expect(await answers.menu({ school: "Mattlidens skola" })).toMatch(/^NOT ALL: Vantaa's list of schools is from Thu 7 January: Vantaa's menu service answered/);
  });

  test("a city as people write it", async () => {
    const { answers } = await program(THURSDAY);
    for (const city of ["Espoo, Finland", "Espoossa", "Esbo"]) expect(await answers.schools({ city })).toMatch(/^3 schools in /);
    expect(await answers.schools({ city: "Helsingin", name: "Munkkiniemi" })).toContain("helsinki:Esim005");
  });

  test("a list that failed is named, and then no name is sure", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.instead = (h) => (h.host === PALMIA ? { status: 500 } : undefined);
    const text = await answers.menu({ school: "Mattlidens skola" });
    expect(text).toMatch(/^NOT ALL: Palmia answered with an error \(500\)[\s\S]*Which school\?[\s\S]*espoo:Mattlidensskola/);
    expect(await answers.schools({ name: "Olemattoman" })).toMatch(/^NOT ALL[\s\S]*No school matches/);
    // With its id it doesn't matter
    expect(await answers.menu({ school: "helsinki:Esim002" })).not.toContain("NOT ALL");
  });

  test("a city whose kinds of places have other names is a failure, not a city without schools", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.types = { espoo: ["Oppilaitokset", "Päiväkodit"] };
    hosts.restaurants.espoo.forEach((r) => (r.type = "Oppilaitokset"));
    expect(await answers.schools({ name: "Mattlidens", city: "Espoo" })).toMatch(/^NOT ALL: Espoo's menu service answered in a form/);
  });

  test("lists are read again after a day, and an old one is used with its date when that fails", async () => {
    const { answers, hosts, clock } = await program(THURSDAY);
    const ask = () => answers.menu({ school: "helsinki:Esim001", when: "tomorrow" });
    await ask();
    clock.at += 23 * HOUR;
    await ask();
    const lists = () => hosts.asked.filter((a) => a === "helsinki list").length;
    expect(lists()).toBe(1);
    clock.at += 2 * HOUR;
    hosts.instead = (h) => (/GetPageInfo/.test(h.path) ? { status: 500 } : undefined);
    const text = await answers.schools({ name: "Ressu", city: "Helsinki" });
    expect(text).toMatch(/^NOT ALL: Helsinki's list of schools is from Thu 7 January: Helsinki's menu service answered with an error/);
    expect(text).toContain("Ressun lukio");
    clock.at += 14 * 24 * HOUR;
    await expect(ask()).rejects.toThrow(/answered with an error \(500\)/);
  });

  test("a record that Palmia no longer renews is marked and comes last", async () => {
    const { answers } = await program(THURSDAY);
    const text = await answers.schools({ city: "Helsinki", name: "Vanhan" });
    expect(text).toContain("Palmia hasn't renewed it since Wed 18 March 2026: another kitchen may cook there now");
    const menu = await answers.menu({ school: "palmia:00000005-0000-4000-8000-000000000000" });
    expect(menu).toMatch(/^NOT ALL: Palmia hasn't renewed this school since Wed 18 March 2026/);
  });

  test("when Palmia's whole list stands still, every answer about it says since when", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.palmia = hosts.palmia.map((s) => ({ ...s, modified: "2026-12-20 02:01:01" }));
    expect(await answers.schools({ name: "Kannelmäki" })).toMatch(/^NOT ALL: Palmia hasn't renewed its list since Sunday 20 December 2026/);
  });

  test("without a name: what's covered and what isn't, and a city that isn't", async () => {
    const { answers, hosts } = await program(THURSDAY);
    const text = await answers.schools({ name: "", city: null });
    for (const said of ["Helsinki: 7 from the city's kitchen, 5 from Palmia", "Espoo: 3 from the city's kitchen", "Vantaa: 4 from the city's kitchen", "Kauniainen: one menu for all the city's schools", "Riihimäki: 1 from Palmia", "Compass Group", "Sodexo"]) expect(text).toContain(said);
    expect(hosts.asked.sort()).toEqual(["espoo list", "helsinki list", "palmia list", "vantaa list"]);
    expect(await answers.schools({ city: "Tampere" })).toMatch(/This server has no schools in Tampere/);
    expect(await answers.schools({ city: "Esbo", name: "Mattlidens skola" })).toContain("espoo:Mattlidensskola");
  });

  test("a long list says how many more there are", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.restaurants.espoo.push(...Array.from({ length: 30 }, (_, i) => ({ Id: `many ${i}`, UniqueCode: `many${i}`, Name: `Moninkertaisen koulu ${i}`, type: "Koulut", groups: ["A"] })));
    const text = await answers.schools({ name: "Moninkertaisen" });
    expect(text.match(/^- /gm)).toHaveLength(20);
    expect(text).toContain("30 schools match");
    expect(text).toContain("10 more aren't shown");
  });
});

describe("one dish", () => {
  test.each(EVERY)("%s: its ingredients and codes, as the kitchen gives them", async (school) => {
    const { answers } = await program(THURSDAY);
    const dish = school.startsWith("kauniainen") ? "papusalaatti" : "kalapata";
    const text = await answers.dish({ school, day: "2027-01-08", dish });
    expect(text).toMatch(dish === "kalapata" ? /Kalapata, Friday 8 January 2027[\s\S]*Ingredients, as the kitchen gives them: “vesi, KALA \(lohi\), peruna, KERMA \(MAITO\)”/ : /“papu, majoneesi \(MUNA\)”/);
    expect(text).toContain("Recipes and products change: this list isn't a promise.");
    expect(text).toContain(SAFE);
    expect(text).not.toMatch(/\bsafe\b|suitable|free of/i);
  });

  test("a dish marked vegan with egg among its allergens is told with both, and nothing is settled", async () => {
    const { answers } = await program(THURSDAY);
    const text = await answers.dish({ school: "kauniainen:koulut", day: "2027-01-08", dish: "Papusalaatti" });
    expect(text).toContain("Vegaaninen");
    expect(text).toContain("Allergens it lists: Munat, Saattaa sisältää: Seesaminsiemenet.");
  });

  test("no ingredients isn't none, and Palmia's two dishes of one name keep their own", async () => {
    const { answers, hosts } = await program(THURSDAY);
    for (const school of ["helsinki:Esim001", PALMIA_ONE]) expect(await answers.dish({ school, day: "2027-01-08", dish: "salaatti" })).toContain("The kitchen gives no ingredients for this dish.");
    hosts.cooked = () => [[{ ...FOODS.fish, ingredients: "lohi" }, FOODS.rice, { ...FOODS.fish, ingredients: "seiti" }]];
    const text = await answers.dish({ school: "palmia:00000003-0000-4000-8000-000000000000", day: "2027-01-08", dish: "Kalapata" });
    expect(text).toMatch(/“lohi”[\s\S]*“seiti”/);
  });

  test("a long list of ingredients is whole, and one that's cut says so first", async () => {
    const { answers, hosts } = await program(THURSDAY);
    const long = (n: number) => `${"vesi, ".repeat(n)}MAAPÄHKINÄ`;
    const ask = () => answers.dish({ school: "helsinki:Esim001", dish: "Lasagne" });
    hosts.cooked = () => [[{ ...FOODS.rice, names: { fi: "Lasagne" }, ingredients: long(990) }]];
    const whole = await ask();
    expect(whole).toContain("MAAPÄHKINÄ");
    expect(whole).not.toContain("NOT ALL");
    const { answers: other, hosts: second } = await program(THURSDAY);
    second.cooked = () => [[{ ...FOODS.rice, names: { fi: "Lasagne" }, ingredients: long(1100) }]];
    const cut = await other.dish({ school: "helsinki:Esim001", dish: "Lasagne" });
    expect(cut).toMatch(/^NOT ALL: The ingredients of Lasagne are too long for this answer\. Their end is missing, and it can have allergens in it\./);
    expect(cut).toContain(SAFE);
  });

  test("several dishes with long lists fit into one answer together, or it says what's left out", async () => {
    const make = (n: number) => () => [Array.from({ length: n }, (_, i) => ({ ...FOODS.rice, names: { fi: `Lasagne ${i} ${"ä".repeat(60)}` }, ingredients: `${i} ${"vesi, ".repeat(300)}MAAPÄHKINÄ` }))];
    for (const [n, said] of [[4, /^NOT ALL: The ingredients of Lasagne 0 .* are too long for this answer/], [60, /^NOT ALL: .*\d+ more dishes of that name don't fit into this answer\. Give more of the name\./]] as const) {
      const { answers, hosts } = await program(THURSDAY);
      hosts.cooked = make(n);
      const text = await answers.dish({ school: "helsinki:Esim001", dish: "Lasagne" });
      expect(text.length).toBeLessThanOrEqual(MOST_CHARACTERS);
      expect(text).toMatch(said);
      expect(text).toContain(SAFE);
    }
  });

  test.each([PALMIA_ONE, "helsinki:Esim001"])("%s: fewer lists than dishes of that name: none is given to either", async (school) => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.cooked = () => [[{ names: { fi: "Keitto" }, diets: ["gluten"] }, { names: { fi: "Keitto" }, diets: [], ingredients: "VEHNÄ" }, FOODS.rice]];
    hosts.instead = (h) => {
      if (/\/restaurant\//.test(h.path)) return changed(hosts, h, ([one]) => void (one.menu_html = one.menu_html.replaceAll("<p></p>", "")));
      return /Nutrients/.test(h.path) ? changed(hosts, h, (list) => void list.shift()) : undefined;
    };
    const text = await answers.dish({ school, dish: "Keitto" });
    expect(text.match(/Which ingredients are this dish's can't be told/g)).toHaveLength(2);
    expect(text).toMatch(/Keitto \[G\], in [^\n]*\nWhich/);
    expect(text).toContain("The kitchen's list for a dish named Keitto:\n- “VEHNÄ”");
    expect(text).not.toContain("Ingredients, as the kitchen gives them");
    expect(await answers.dish({ school, dish: "Riisi" })).toContain("Ingredients, as the kitchen gives them: “vesi, riisi”");
  });

  test("ingredients are each day's and each group's own, also when two groups have one name", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.restaurants.espoo[0]!.groups = ["Oppilaat", "Oppilaat"];
    hosts.instead = (h) => {
      if (/DinerGroups/.test(h.path)) return changed(hosts, h, (groups) => void (groups[1].DinerGroupId = "diner two"));
      return /Nutrients/.test(h.path) ? { body: JSON.stringify([{ Dish: "Linssipata", IngredientName: `${h.body.includes("diner two") ? "MAAPÄHKINÄ" : "vesi"} ${/2027-01-\d\d/.exec(h.path)![0]}` }]) } : undefined;
    };
    for (const day of ["2027-01-07", "2027-01-08"]) {
      const text = await answers.dish({ school: "espoo:Mallikoulujalukio", dish: "Linssipata", day });
      expect(text).toContain(`“vesi ${day}”`);
      expect(text).toContain(`“MAAPÄHKINÄ ${day}”`);
    }
  });

  test("the time is that of the older answer, when the menu was read again and the ingredients weren't", async () => {
    const { answers, clock } = await program("2027-01-07T08:00:00+02:00");
    const ask = () => answers.dish({ school: "helsinki:Esim001", dish: "Linssipata", day: "2027-01-07" });
    await answers.menu({ school: "helsinki:Esim001" });
    clock.at += 2.9 * HOUR;
    expect(await ask()).toContain("read 08:00: ");
    clock.at += 2.5 * HOUR;
    expect(await ask()).toContain("read 10:54: ");
  });

  test("a dish in more meals than are looked at says so", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.cooked = () => Array.from({ length: 6 }, () => [FOODS.fish]);
    expect(await answers.dish({ school: "vantaa:EsimKO", dish: "Kalapata" })).toMatch(/^NOT ALL: It's in 6 meals, and only 4 were looked at\./);
    expect(hosts.asked.filter((a) => a === "vantaa ingredients")).toHaveLength(4);
  });

  test("outside Palmia's and Kauniainen's two weeks nobody is asked, and names that aren't in English are said to be Finnish", async () => {
    const { answers, hosts } = await program(THURSDAY);
    for (const school of [PALMIA_ONE, "kauniainen:koulut"]) {
      const asked = () => hosts.asked.filter((a) => a === "palmia school" || a === "kauniainen").length;
      const before = asked();
      expect(await answers.dish({ school, dish: "Kalapata", day: "2027-01-27" })).toContain("Wed 27 January can be asked for from Mon 18 January on.");
      expect(asked()).toBe(before);
    }
    expect(await answers.dish({ school: "kauniainen:koulut", dish: "Papusalaatti", language: "en" })).toContain("This kitchen has no names in English, so they're in Finnish.");
  });

  test("the same dish in both lunches is told once, and in two languages by its own name", async () => {
    const { answers } = await program(THURSDAY);
    const text = await answers.dish({ school: "helsinki:Esim001", day: "2027-01-07", dish: "riisi" });
    expect(text.match(/“vesi, riisi”/g)).toHaveLength(1);
    expect(await answers.dish({ school: "helsinki:Esim001", day: "2027-01-07", dish: "fiskgryta", language: "sv" })).toContain("Fiskgryta");
  });

  test("the end of a dish's name finds it too, when nothing begins with it", async () => {
    const { answers } = await program(THURSDAY);
    const both = await answers.dish({ school: "helsinki:Esim001", day: "2027-01-08", dish: "pata" });
    expect(both).toMatch(/^Linssipata, Kalapata, Friday 8 January 2027/);
    expect(await answers.dish({ school: "helsinki:Esim001", day: "2027-01-08", dish: "salaatti" })).toMatch(/^Salaatti, /);
    expect(await answers.dish({ school: "helsinki:Esim001", day: "2027-01-08", dish: "ta" })).toContain("No dish matches");
  });

  test("a word that no dish has gives that day's dishes, and a day without a menu says so", async () => {
    const { answers } = await program(THURSDAY);
    expect(await answers.dish({ school: "helsinki:Esim001", day: "2027-01-08", dish: "pizza" })).toMatch(/No dish matches "pizza" on Fri 8 January\. That day has: Linssipata, Ketsuppi, Salaatti, Kalapata\./);
    const { answers: other, hosts: second } = await program(THURSDAY);
    second.cooked = holiday("2027-01-08", "2027-01-08");
    expect(await other.dish({ school: "helsinki:Esim001", day: "2027-01-08", dish: "Kalapata" })).toContain("No menu is published for Fri 8 January.");
  });

  test("when the ingredients can't be had, that's said and nothing else", async () => {
    const { answers, hosts } = await program(THURSDAY);
    hosts.instead = (h) => (/Nutrients/.test(h.path) ? { status: 500 } : undefined);
    const text = await answers.dish({ school: "vantaa:EsimKO", day: "2027-01-08", dish: "Kalapata" }).catch((e: Error) => e.message);
    expect(text).toMatch(/answered with an error \(500\)/);
    expect(text).not.toContain("gives no ingredients");
  });
});

test("an answer that begins and never ends is given up in time", async () => {
  const stuck = async () => new Response(new ReadableStream({ start: (c) => c.enqueue(new Uint8Array(3)) }));
  await expect(read({ ms: 50, bytes: 10 }, stuck)).rejects.toBeInstanceOf(NoAnswer);
});

describe("what goes out", () => {
  test("only what's needed, by this program's own name, without cookies", async () => {
    const { answers, hosts } = await program(THURSDAY);
    for (const school of EVERY) await answers.menu({ school });
    await answers.dish({ school: "vantaa:EsimKO", day: "2027-01-08", dish: "Kalapata" });
    for (const h of hosts.heard) {
      expect(h.headers["user-agent"]).toMatch(/^fi-school-lunch-mcp-app\/\d/);
      expect(h.headers.accept).toBe("application/json");
      for (const name of ["cookie", "origin", "referer"]) expect(h.headers).not.toHaveProperty(name);
      expect(h.method === "POST" ? h.headers["content-type"] : "application/json").toBe("application/json");
    }
    const group = JSON.parse(hosts.heard.find((h) => /VantaaAromieMenus.*RestaurantMeals/.test(h.path))!.body);
    expect(group).toMatchObject({ Name: "Yläkoulu", DinerGroupId: "diner Yläkoulu", SuitabilityDietIds: [] });
    expect(new Set(hosts.heard.map((h) => h.host))).toEqual(new Set([HELSINKI, CGI, PALMIA, MEALDOO]));
  });

  test("a cold question by name asks each service for little, one at a time", async () => {
    const { answers, hosts } = await program(THURSDAY);
    let [open, most] = [0, 0];
    hosts.instead = async (h) => {
      if (h.host !== CGI) return undefined;
      most = Math.max(most, ++open);
      await new Promise((r) => setTimeout(r, 20));
      open--;
      return undefined;
    };
    await Promise.all([answers.menu({ school: "Mattlidens skola" }), answers.menu({ school: "vantaa:EsimKO" })]);
    expect(most).toBe(1);
    expect(hosts.heard.length).toBeLessThanOrEqual(12);
  });

  test("two questions at once for the same thing are one", async () => {
    const { answers, hosts } = await program(THURSDAY);
    await Promise.all(Array.from({ length: 4 }, () => answers.menu({ school: "vantaa:EsimKO" })));
    expect(hosts.asked).toEqual(["vantaa list", "vantaa groups", "vantaa menus", "vantaa codes"]);
  });

  test("no row's name shows which school or town was asked about for a menu", async () => {
    const { clock } = await program(THURSDAY);
    const { database } = memory();
    // As on Cloudflare
    const kept = new Kept(database, new Keys("a key"), () => clock.at);
    const answers = new Answers(sourcesOver(new Gate(kept, send, (_, run) => run())), () => clock.at);
    for (const school of EVERY) await answers.menu({ school });
    await answers.dish({ school: "vantaa:EsimKO", dish: "Kalapata" });
    const names = database.all("SELECT name FROM kept").map((r) => String(r["name"]));
    // Two groups in Espoo
    expect(names.filter((n) => /^menu [\w-]{43}$/.test(n))).toHaveLength(6);
    // The rest shows a city or a kitchen, and SECURITY.md says so
    expect(names.filter((n) => !/^(menu|school-groups|ingredients) [\w-]{43}$/.test(n)).sort()).toEqual(["codes espoo diets fi", "codes helsinki diets fi", "codes vantaa diets fi", "schools espoo", "schools helsinki", "schools palmia", "schools vantaa", "times asked cgi", "times asked helsinki", "times asked mealdoo", "times asked palmia"]);
  });

  test("the pictures in Espoo's menus aren't kept", async () => {
    const { answers, database } = await program(THURSDAY);
    await answers.menu({ school: "espoo:Mallikoulujalukio" });
    const longest = Math.max(...database.all("SELECT length(value) AS n FROM kept").map((r) => Number(r["n"])));
    expect(longest).toBeLessThan(30_000);
  });
});
