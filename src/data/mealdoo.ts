/** Mealdoo, where Kauniainen publishes one menu for all of its schools. What was seen of it: docs/sources.md. */
import { z } from "zod";
import { cut, tidy } from "../text.ts";
import { dateOf, type Days, eachDay, isWeekend, mondayOf, twoWeeks } from "../when.ts";
import { type Gate, HOSTS, HOUR, type Kitchen } from "./gate.ts";
import type { DayMenu, Dish, Group, Language, Meal, Menu, School, Schools, Source } from "./source.ts";

const KITCHEN: Kitchen = { ...HOSTS.mealdoo, host: HOSTS.mealdoo };
const URL = "https://api.fi.poweresta.com/publicmenu/dates/kauniainen/koulut/";

/** One entry for each language, and what isn't given in one is left out there */
const said = <T extends z.ZodRawShape>(more: T) => z.array(z.object({ language: z.string(), ...more })).nullish();
const words = z.array(z.string()).nullish();
const names = said({ name: z.string().nullish() });
const Answer = z.array(z.object({ date: z.string(), allSuccessful: z.boolean().nullish(), tenantFound: z.boolean().nullish(), siteFound: z.boolean().nullish(), data: z.object({ mealOptions: z.array(z.object({ names, rows: z.array(z.unknown()) })) }).nullish() })).min(1);
const Row = z.object({ names, diets: said({ diets: words }), allergens: said({ allergens: words }), ingredients: said({ ingredients: z.string().nullish() }) });

/** In this language or, where the kitchen left it out or empty, in Finnish */
function inLanguage<E extends { language: string }, T>(all: E[] | null | undefined, language: Language, of: (entry: E) => T | null | undefined): T | undefined {
  for (const one of [language, "fi"]) {
    const entry = all?.find((e) => e.language === one);
    const found = entry && of(entry);
    if (Array.isArray(found) ? found.length : found) return found!;
  }
  return undefined;
}
const list = (all: string[] | undefined): string[] => (all ?? []).map(tidy).filter(Boolean);
const nameIn = (all: z.infer<typeof names>, language: Language): string => cut(inLanguage(all, language, (n) => tidy(n.name ?? "")) ?? "", 150);

function dishOf(data: unknown, language: Language): Dish | undefined {
  const row = Row.safeParse(data).data;
  const name = row && nameIn(row.names, language);
  if (!name) return undefined;
  return { name, codes: list(inLanguage(row.diets, language, (d) => d.diets)), labels: [], allergens: list(inLanguage(row.allergens, language, (a) => a.allergens)), ingredients: tidy(inLanguage(row.ingredients, language, (i) => i.ingredients) ?? "") };
}

const SCHOOL: School = {
  id: "kauniainen:koulut",
  name: "All the city's schools",
  city: "Kauniainen",
  kitchen: "the city's kitchen",
  // The service doesn't name them. These are the city's own schools
  also: ["Mäntymäen koulu", "Kasavuoren koulu", "Kauniaisten lukio", "Granhultsskolan", "Hagelstamska skolan", "Gymnasiet Grankulla samskola"],
};

class Mealdoo implements Source {
  readonly id = "kauniainen";
  readonly whose = "Kauniainen's";
  readonly made = "Kauniainen's kitchen";
  readonly cities = ["Kauniainen"];
  readonly window = twoWeeks;
  private gate: Gate;

  constructor(gate: Gate) {
    this.gate = gate;
  }

  schools = async (): Promise<Schools> => ({ schools: [SCHOOL], missing: [] });

  async menu(_: School, __: Days, asked: Language): Promise<Menu> {
    const today = dateOf(this.gate.now());
    const language = asked === "sv" ? "sv" : "fi";
    const window = twoWeeks(today);
    const { at, days } = await this.gate.keep<{ at: number; days: DayMenu[] }>(
      KITCHEN,
      this.gate.named("menu", "kauniainen", mondayOf(today), language),
      async () => {
        // One day after next Sunday, and it answers nothing at all but an error
        const dates = eachDay(window);
        const read = await this.gate.ask(KITCHEN, `${URL}?menu=koulu&dates=${dates.join(",")}`, (json) => {
          const answer = Answer.parse(json);
          const all = dates.map((date): DayMenu => {
            const found = answer.find((d) => d.date.slice(0, 10) === date);
            const whole = found && found.allSuccessful !== false && found.tenantFound !== false && found.siteFound !== false;
            // A day that's over is dropped, and that says nothing. For any other, only an empty list says that there's no menu
            if (!whole || !found.data) return { day: date, meals: [], ...(date >= today && !(whole && isWeekend(date)) && { unread: true }) };
            const meals = found.data.mealOptions.map((m) => ({ name: nameIn(m.names, language) || "Without a name", read: m.rows.map((row) => dishOf(row, language)) }));
            const unread = meals.flatMap((m) => m.read).filter((dish) => !dish).length;
            const readable = meals.map((m) => ({ name: m.name, dishes: m.read.filter((dish) => dish !== undefined) })).filter((m) => m.dishes.length);
            return { day: date, meals: readable, ...(unread && (readable.length ? { lost: unread } : { unread: true })) };
          });
          if (all.filter((d) => d.day >= today).every((d) => d.unread)) throw new Error("Nothing that can be read");
          return all;
        });
        return { at: this.gate.now(), days: read.filter((d) => d.meals.length || d.unread) };
      },
      (menu) => (menu.days.length && !menu.days.some((d) => d.unread) ? 3 : 1) * HOUR,
    );
    return { at, until: window.to, groups: [{ name: "", days }], of: 1, undated: false, missing: [], language };
  }

  withIngredients = async (_school: School, _group: Group, _day: DayMenu, meal: Meal) => ({ at: Infinity, dishes: meal.dishes });
}

export const mealdoo = (gate: Gate): Source => new Mealdoo(gate);
