/** Palmia, which cooks for some schools of several cities. What was seen of its service: docs/sources.md. */
import { z } from "zod";
import { cut, tidy } from "../text.ts";
import { addDays, dateOf, type Day, type Days, isDay, mondayOf, sayDay, twoWeeks, withYear } from "../when.ts";
import { join } from "./aromi.ts";
import { type Gate, HOSTS, HOUR, type Kitchen } from "./gate.ts";
import { type DayMenu, type Dish, type Group, type Language, LANGUAGES, type Meal, type Meanings, type Menu, type School, type Schools, type Source } from "./source.ts";
import { readTags } from "./tags.ts";

const KITCHEN: Kitchen = { ...HOSTS.palmia, host: HOSTS.palmia };
const URL = "https://www.palmia.fi/wp-json/aromi/v1";
const TYPE = "Koulut ja päiväkodit";
/** Of the same type in its list. A name that says neither stays, so that no school is lost without a word */
const NO_SCHOOL = /päiväko[td]i|daghem|day ?care|leikkipuisto|lastentalo|palvelukeskus|förskola/i;
/** Its records are renewed every night. One that isn't for so many days has ended */
const OLD_DAYS = 7;

const Places = z.array(z.object({ restaurant_id: z.string(), restaurant_type: z.string().nullish(), restaurant_name: z.string(), restaurant_address: z.string().nullish(), restaurant_address_city: z.string().nullish(), modified: z.string() })).min(1);
const One = z.array(z.object({ modified: z.string(), menu_html: z.string() })).min(1);

interface Page {
  at: number;
  modified: Day;
  languages: Record<Language, { days: DayMenu[]; means: Meanings; undated: number }>;
}

function dayIn(heading: string): Day | undefined {
  const [, d = "", m = "", y = ""] = /(\d{1,2})[./](\d{1,2})[./](\d{4})/.exec(heading) ?? [];
  const day = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  return isDay(day) ? day : undefined;
}

/** Both weeks in all three languages. The ingredients are in windows that open over the page, one after each meal. */
export function readPage(html: string): Pick<Page, "languages"> {
  const languages: Page["languages"] = { fi: { days: [], means: [], undated: 0 }, sv: { days: [], means: [], undated: 0 }, en: { days: [], means: [], undated: 0 } };
  const parts = new Set<string>();
  let [begun, dishes] = [0, 0];
  /** Under a heading whose date can't be read */
  let undated = false;
  let here: Page["languages"][Language] | undefined;
  let day: DayMenu | undefined;
  let meal: Meal | undefined;
  let dish: Dish | undefined;
  /** The window's dishes, while one is read */
  let list: { name: string; ingredients: string }[] | undefined;
  let named: string | undefined;
  const closeWindow = () => {
    if (list && meal) meal.dishes = join(meal.dishes, list);
    list = named = undefined;
  };
  readTags(html, {
    open({ name, classes, title }) {
      const is = (one: string) => classes.includes(one);
      if (is("aromi-this-week") || is("aromi-next-week")) {
        closeWindow();
        day = meal = dish = undefined;
        undated = false;
        const language = LANGUAGES.find((l) => is(`aromi-menu-language-${l}`));
        here = language && languages[language];
        if (here) parts.add(`${language} ${is("aromi-this-week")}`);
        return undefined;
      }
      if (is("aromi-menu-day")) {
        closeWindow();
        day = meal = dish = undefined;
        undated = false;
        begun++;
        return undefined;
      }
      if (is("aromi-menu-day-name")) {
        const week = here;
        return (text) => {
          const found = dayIn(text);
          undated = !found;
          if (!found && week) week.undated++;
          else if (found) week?.days.push((day = { day: found, meals: [] }));
        };
      }
      if (is("aromi-menu-day-meal")) {
        closeWindow();
        dish = undefined;
        meal = { name: "", dishes: [] };
        day?.meals.push(meal);
        return undefined;
      }
      if (is("aromi-popup")) {
        closeWindow();
        list = [];
        return undefined;
      }
      if (list) {
        // It repeats the names and codes first, and then has each dish under a heading
        if (name === "h4" && is("aromi-popup-meal-name")) return (text) => void (named = cut(tidy(text), 150));
        if (name === "p" && !classes.length && named !== undefined) {
          const of = { name: named, ingredients: "" };
          list.push(of);
          named = undefined;
          return (text) => void (of.ingredients = tidy(text));
        }
        return undefined;
      }
      if (!meal) return undefined;
      const [at, on] = [meal, dish];
      if (is("aromi-menu-meal-category")) return (text) => void (at.name ||= cut(tidy(text), 80));
      if (is("aromi-menu-day-meal-name"))
        return (text) => {
          dishes++;
          dish = { name: cut(tidy(text), 150), codes: [], labels: [] };
          // Then a day begins in another way, and its dishes would be lost without a word
          if (!day && !undated) throw new Error("Another form");
          if (dish.name) at.dishes.push(dish);
          else if (day) day.lost = (day.lost ?? 0) + 1;
        };
      if (is("diet-character") && on && here) {
        const { means } = here;
        return (text) => {
          const code = cut(tidy(text), 30);
          if (!code) return;
          on.codes.push(code);
          if (title && !means.some(([known]) => known === code)) means.push([code, cut(tidy(title), 80)]);
        };
      }
      if (name === "img" && is("aromi-symbol") && on && title) on.labels.push(cut(tidy(title), 300));
      return undefined;
    },
  });
  closeWindow();
  // A page that's built in another way would otherwise look like two weeks of holiday
  if (parts.size !== 2 * LANGUAGES.length || (begun && !dishes)) throw new Error("Another form");
  for (const language of LANGUAGES) languages[language].days = languages[language].days
      .map((d): DayMenu => {
        const meals = d.meals.filter((m) => m.dishes.length);
        // It has meals, so it isn't a day without a menu
        return d.meals.length && !meals.length ? { day: d.day, meals, unread: true } : { ...d, meals };
      })
      .filter((d) => d.meals.length || d.unread);
  return { languages };
}

const without = (meal: Meal): Meal => ({ ...meal, name: meal.name || "Without a name" });

class Palmia implements Source {
  readonly id = "palmia";
  readonly whose = "Palmia's";
  readonly made = "Palmia";
  readonly window = twoWeeks;
  private gate: Gate;

  constructor(gate: Gate) {
    this.gate = gate;
  }

  async schools(): Promise<Schools> {
    const { at, value, old } = await this.gate.list(KITCHEN, "schools palmia", () =>
      this.gate.ask(KITCHEN, `${URL}/restaurants`, (json) => {
        const places = Places.parse(json);
        const ofSchools = places.filter((p) => p.restaurant_type === TYPE);
        if (!ofSchools.length) throw new Error("No schools");
        const newest = ofSchools.map((p) => p.modified.slice(0, 10)).filter(isDay).sort().at(-1);
        if (!newest) throw new Error("No dates");
        const schools = ofSchools
          .filter((p) => !NO_SCHOOL.test(p.restaurant_name))
          .map((p): School => {
            const renewed = p.modified.slice(0, 10);
            const [street, city] = [cut(tidy(p.restaurant_address ?? ""), 100), cut(tidy(p.restaurant_address_city ?? ""), 40)];
            return { id: `palmia:${p.restaurant_id}`, name: cut(tidy(p.restaurant_name), 100), city, kitchen: "Palmia", ...(street && { street }), ...(isDay(renewed) && renewed < addDays(newest, -OLD_DAYS) && { old: renewed }) };
          });
        return { newest, schools };
      }),
    );
    const missing = old ? [`Palmia's list of schools is from ${sayDay(dateOf(at))}: ${old}`] : [];
    if (value.newest < addDays(dateOf(this.gate.now()), -OLD_DAYS)) missing.push(`Palmia hasn't renewed its list since ${withYear(value.newest)}, so its schools and menus can be out of date.`);
    return { schools: value.schools, missing };
  }

  async menu(school: School, _: Days, language: Language): Promise<Menu> {
    const today = dateOf(this.gate.now());
    const page = await this.gate.keep<Page>(
      KITCHEN,
      // On Monday another week is "this week"
      this.gate.named("menu", school.id, mondayOf(today)),
      async () => ({
        at: this.gate.now(),
        ...(await this.gate.ask(KITCHEN, `${URL}/restaurant/${encodeURIComponent(school.id.slice("palmia:".length))}`, (json) => {
          const { modified, menu_html: html } = One.parse(json)[0]!;
          return { modified: modified.slice(0, 10), ...readPage(html) };
        }, { school: school.id })),
      }),
      (p) => (p.languages.fi.days.length ? 3 : 1) * HOUR,
    );
    const missing: string[] = [];
    if (school.old) missing.push(`Palmia hasn't renewed this school since ${sayDay(school.old)} ${school.old.slice(0, 4)}: another kitchen may cook there now.`);
    else if (page.modified < mondayOf(today)) missing.push(`Palmia renewed this page on ${sayDay(page.modified)}, so this week can be missing.`);
    const { days, means, undated } = page.languages[language];
    if (undated) missing.push(`${undated} ${undated === 1 ? "day" : "days"} on the kitchen's page couldn't be read, and it isn't known which.`);
    return { at: page.at, until: twoWeeks(today).to, groups: [{ name: "", days: days.map((d) => ({ ...d, meals: d.meals.map(without) })), codes: { means } }], of: 1, undated: undated > 0, missing, language };
  }

  withIngredients = async (_school: School, _group: Group, _day: DayMenu, meal: Meal) => ({ at: Infinity, dishes: meal.dishes });
}

export const palmia = (gate: Gate): Source => new Palmia(gate);
