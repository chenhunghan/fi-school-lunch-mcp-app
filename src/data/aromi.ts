/** Aromi, the program behind the menu pages of Helsinki's, Espoo's and Vantaa's own kitchens. What was seen of it: docs/sources.md. */
import { createHash } from "node:crypto";
import { z } from "zod";
import { cut, tidy } from "../text.ts";
import { Tell } from "../tell.ts";
import { addDays, dateOf, type Day, type Days, eachDay, isDay, isWeekend, mondayOf, sayDay, weekday } from "../when.ts";
import { type Gate, HOSTS, HOUR, type Kitchen, type Listed } from "./gate.ts";
import type { DayMenu, Dish, Group, Language, Meal, Meanings, Menu, School, Schools, Source } from "./source.ts";

interface City {
  name: string;
  base: string;
  kitchen: Kitchen;
  /** Which kinds of places are schools, and what tells two of one name apart */
  types: Record<string, string | undefined>;
}
const CITIES: City[] = [
  { name: "Helsinki", base: "https://aromi.hel.fi/AromieMenus/{L}/Default/PALKE/_", kitchen: { ...HOSTS.helsinki, host: HOSTS.helsinki }, types: { Kouluravintolat: undefined } },
  { name: "Espoo", base: "https://aromimenu.cgisaas.fi/EspooAromieMenus/{L}/Default/ESPOO/_", kitchen: { id: "espoo", name: "Espoo's menu service", host: HOSTS.cgi }, types: { Koulut: undefined } },
  { name: "Vantaa", base: "https://aromimenu.cgisaas.fi/VantaaAromieMenus/{L}/Default/Vantti/_", kitchen: { id: "vantaa", name: "Vantaa's menu service", host: HOSTS.cgi }, types: { Alakoulut: "lower classes", Yläkoulut: "upper classes", Lukiot: "general upper secondary", "Toisen asteen oppilaitokset": "vocational" } },
];

/** So far a menu is asked for at once: the answer also shows when the next lunch is */
const DAYS = 28;
const MOST_GROUPS = 4;
const FRESH = 3 * HOUR;
/**
 * A school's groups are read again on a weekday of its own, so a week later at the
 * latest. A week from when they were read would put more and more schools on
 * Monday, because nobody asks at the weekend.
 */
function groupsFrom(school: string, today: Day): Day {
  const own = createHash("sha256").update(school).digest()[0]! % 5;
  return addDays(today, -((weekday(today) - own + 7) % 7));
}
/** A week, and the day on which they couldn't be read again */
const GROUPS_END = 8 * 24 * HOUR;
/** So long the groups that a school had before are looked at for a day that the new ones don't have: a new term's can begin later */
const BEFORE = 7 * 24 * HOUR;

/** With what the groups before have for days on which none of the new ones has anything */
function withBefore(menu: Menu, before: Menu): Menu {
  const has = new Set(menu.groups.flatMap((g) => g.days.map((d) => d.day)));
  const more = before.groups.map((g) => ({ ...g, before: true, days: g.days.filter((d) => !has.has(d.day)) })).filter((g) => g.days.length);
  return {
    ...menu,
    at: more.length ? Math.min(menu.at, before.at) : menu.at,
    groups: [...more, ...menu.groups],
    undated: menu.undated || before.undated || before.missing.length > 0,
    missing: [...new Set([...menu.missing, ...before.missing])],
  };
}
const text = z.string().transform(tidy).pipe(z.string().min(1));

const PageInfo = z.object({
  OrgCultures: z.array(z.object({ Id: z.string(), OrgCultureCode: z.string() })),
  RestaurantTypes: z.array(z.object({ Id: z.string(), Name: z.string() })),
  Restaurants: z.array(z.unknown()),
});
const Restaurant = z.object({ Id: z.string(), UniqueCode: z.string().nullish(), Name: text, BcRestaurantTypeId: z.string().nullish() });
/** Sent back as it came, with all that's in it */
const Groups = z.array(z.looseObject({ Name: z.string(), DietGroupId: z.string() }));
type DinerGroup = z.infer<typeof Groups>[number];
interface Diners {
  all: DinerGroup[];
  /** The ones that they've taken the place of, and when */
  before?: { at: number; all: DinerGroup[] };
}
const Dated = z.object({ Date: z.string() });
const DayData = z.object({ Date: z.string(), DateOffset: z.string(), Meals: z.array(z.object({ MealId: z.string(), MealName: z.string().nullish(), Dishes: z.array(z.unknown()) })) });
const DishData = z.object({ DishName: text, DietDetails: z.string().nullish(), RecipeLabelsPicture: z.array(z.object({ FileName: z.string().nullish() })).nullish() });
const Legend = z.array(z.object({ Code2: z.string().nullish(), Name: z.string().nullish() }));
const Ingredients = z.array(z.object({ Dish: z.string(), IngredientName: z.string().nullish() }));

interface Place extends School {
  /** What the service calls it. It isn't given out: the id is, which people can read */
  guid: string;
}
interface List {
  places: Place[];
  /** So many places couldn't be read */
  lost: number;
  cultures: Record<string, string>;
}
interface AromiMeal extends Meal {
  id: string;
}
interface AromiDay extends DayMenu {
  offset: string;
  meals: AromiMeal[];
}
interface AromiGroup extends Group {
  days: AromiDay[];
  asked: DinerGroup;
  /** Which group, for the names of what's kept. Two can have one name */
  key: string;
}
interface OneMenu {
  at: number;
  days: AromiDay[];
  /** Days that couldn't be read, and whose date isn't known */
  lost: number;
}

export const codesOf = (details: string): string[] => [...new Set(details.split(/[,;]/).map((code) => cut(tidy(code), 30)).filter(Boolean))];

function dishOf(data: unknown): Dish | undefined {
  const dish = DishData.safeParse(data).data;
  return dish && { name: cut(dish.DishName, 150), codes: codesOf(dish.DietDetails ?? ""), labels: (dish.RecipeLabelsPicture ?? []).map((l) => cut(tidy(l.FileName ?? ""), 300)).filter(Boolean) };
}

/** The first ten characters are the day in Finland. Through a clock it could become the one before */
function daysOf(json: unknown): Omit<OneMenu, "at"> {
  const all = z.array(z.unknown()).parse(json).map((one): AromiDay | undefined => {
    const day = Dated.safeParse(one).data?.Date.slice(0, 10) ?? "";
    if (!isDay(day)) return undefined;
    const data = DayData.safeParse(one).data;
    if (!data) return { day, offset: "", meals: [], unread: true };
    const { DateOffset: offset, Meals } = data;
    const meals = Meals.map((m) => ({ id: m.MealId, name: cut(tidy(m.MealName ?? "") || "Without a name", 80), read: m.Dishes.map(dishOf) }));
    const lost = meals.flatMap((m) => m.read).filter((dish) => !dish).length;
    return { day, offset, meals: meals.map(({ read, ...meal }) => ({ ...meal, dishes: read.filter((dish) => dish !== undefined) })).filter((m) => m.dishes.length), ...(lost && { lost }) };
  }).map((d) => (d?.lost && !d.meals.length ? { day: d.day, offset: d.offset, meals: [], unread: true } : d));
  // Not one that's understood: it has another form now
  if (all.length && all.every((d) => !d || d.unread)) throw new Error("Another form");
  return { days: all.filter((d) => d !== undefined).filter((d) => d.meals.length || d.unread), lost: all.filter((d) => !d).length };
}

/** The ingredients by the dishes' names. Two of one name are told apart by their order, which says nothing when one of them has no list. */
export function join(dishes: Dish[], list: { name: string; ingredients: string }[]): Dish[] {
  return dishes.map((dish, i) => {
    const lists = list.filter((l) => l.name === dish.name).map((l) => l.ingredients);
    if (!lists.length) return dish;
    if (lists.length !== dishes.filter((d) => d.name === dish.name).length) return { ...dish, unsure: lists };
    return { ...dish, ingredients: lists[dishes.slice(0, i).filter((d) => d.name === dish.name).length]! };
  });
}

class Aromi implements Source {
  readonly id: string;
  readonly whose: string;
  readonly made: string;
  readonly cities: string[];
  private city: City;
  private gate: Gate;

  constructor(city: City, gate: Gate) {
    this.city = city;
    this.gate = gate;
    this.id = city.kitchen.id;
    this.whose = `${city.name}'s`;
    this.made = `${city.name}'s city kitchen`;
    this.cities = [city.name];
  }

  private base = (language: Language): string => this.city.base.replace("{L}", language.toUpperCase());
  page = (language: Language): string => `${this.base(language)}/Page/home`;
  private url = (language: Language, path: string, query: Record<string, string>): string => `${this.base(language)}/api/${path}?${new URLSearchParams(query)}`;

  private list() {
    const { kitchen } = this.city;
    return this.gate.list(kitchen, `schools ${this.id}`, () => this.gate.ask(kitchen, this.url("fi", "Common/Page/GetPageInfo", { currentpage: new URL(this.page("fi")).pathname }), (json) => this.places(json)));
  }
  private places(json: unknown): List {
    const { OrgCultures, RestaurantTypes, Restaurants } = PageInfo.parse(json);
    const { types, name: city } = this.city;
    const kinds = new Map(RestaurantTypes.map((t) => [t.Id, tidy(t.Name)]));
    const all = Restaurants.map((r) => Restaurant.safeParse(r).data).filter((r) => r !== undefined);
    const schools = all.map((r) => ({ ...r, type: kinds.get(r.BcRestaurantTypeId ?? "") ?? "" })).filter((r) => Object.hasOwn(types, r.type));
    // Another word for "schools" would otherwise look like a city without any
    if (!schools.length) throw new Error("No schools");
    const uses = Map.groupBy(schools, (s) => s.UniqueCode);
    return {
      lost: Restaurants.length - all.length,
      cultures: Object.fromEntries(OrgCultures.map((c) => [c.OrgCultureCode.toLowerCase(), c.Id])),
      places: schools.map(({ Id, UniqueCode, Name, type }) => ({
        id: `${this.id}:${UniqueCode && uses.get(UniqueCode)!.length === 1 ? UniqueCode : Id}`,
        name: cut(Name, 100),
        city,
        kitchen: "the city's kitchen",
        guid: Id,
        ...(types[type] && { level: types[type] }),
      })),
    };
  }

  async schools(): Promise<Schools> {
    const { at, value, old } = await this.list();
    const missing = old ? [`${this.whose} list of schools is from ${sayDay(dateOf(at))}: ${old}`] : [];
    if (value.lost) missing.push(`${value.lost} of the places in ${this.whose} list couldn't be read.`);
    return { schools: value.places, missing };
  }

  async menu(school: School, { from, to }: Days, language: Language): Promise<Menu> {
    const { kitchen } = this.city;
    const now = this.gate.now();
    const today = dateOf(now);
    const monday = mondayOf(today);
    const start = from >= monday && to < addDays(monday, DAYS) ? monday : mondayOf(from);
    /** Which groups the school has: read again unless `isGood`, and when that fails the last ones, with the reason */
    const groups = (isGood: (at: number) => boolean) =>
      this.gate.list<Diners>(
        kitchen,
        this.gate.named("school-groups", school.id, ...(start === monday ? [] : [start])),
        async (had) => {
          const all = await this.gate.ask(kitchen, this.url("fi", "GetRestaurantPublicDinerGroups", { id: (school as Place).guid, startDate: start, endDate: addDays(start, DAYS - 1) }), (json) => Groups.parse(json), { school: school.id });
          const before = had && JSON.stringify(had.all) !== JSON.stringify(all) ? { at: now, all: had.all } : had?.before;
          return { all, ...(before && { before }) };
        },
        // Reading the ones of now again doesn't keep the ones before for longer
        { isGood, ends: ({ before }) => (before ? before.at + BEFORE - this.gate.now() : GROUPS_END) },
      );
    let failed: Tell | undefined;
    const read = (all: DinerGroup[], when: Omit<Listed<unknown>, "value">) =>
      this.read(school, all, when, start, language).catch((err: unknown) => {
        if (!(err instanceof Tell)) throw err;
        failed = err;
        return undefined;
      });
    const asked = eachDay({ from, to }).filter((day) => !isWeekend(day));
    const days = asked.filter((day) => day >= today);
    const has = (group: Group, day: Day): boolean => group.days.some((d) => d.day === day);
    /** Whether the groups that the school had before may have a day that's missing here, also one that's over */
    const lacks = (groups: Group[], { before }: Diners): boolean => before !== undefined && !asked.every((day) => groups.some((g) => has(g, day)));

    const known = await groups((at) => dateOf(at) >= groupsFrom(school.id, today));
    const menu = await read(known.value.all, known);
    const whole = menu?.groups.length === Math.min(known.value.all.length, MOST_GROUPS);
    const isDone = menu !== undefined && whole && menu.groups.every((g) => g.days.length && days.every((day) => has(g, day)));
    if (isDone && !lacks(menu.groups, known.value)) return menu;

    // A day without lunch, or an error, can also mean that the school is in other groups by now
    const again = isDone ? known : await groups((at) => at > now - (known.value.all.length ? FRESH : HOUR));
    const second = again.at > known.at ? await read(again.value.all, again) : menu;
    const why = again.old ?? (second ? undefined : failed!.message);
    if (second && !why) {
      const { before } = again.value;
      if (!before || !lacks(second.groups, again.value)) return second;
      // In doubt, whenever they were read: the school doesn't have them any more
      const old = await read(before.all, { at: 0 });
      return old ? withBefore(second, old) : { ...second, undated: true, missing: [...second.missing, `The menu that this school had before is missing: ${failed!.message}`] };
    }
    if (!menu?.groups.some((g) => g.days.length)) throw new Tell(why!);
    if (menu.missing.some((one) => one.includes(why!))) return { ...menu, undated: true };
    const { groupsAt: _, ...rest } = menu;
    return { ...rest, undated: true, missing: [...menu.missing, again.old === undefined ? why! : this.sayFrom(again)] };
  }

  private sayFrom = ({ at, old }: { at: number; old?: string }): string => `${this.gate.say.oldGroups(at)}: ${old}`;

  private async read(school: School, groups: DinerGroup[], { at: asOf, old }: Omit<Listed<unknown>, "value">, start: Day, language: Language): Promise<Menu> {
    const { kitchen } = this.city;
    const { guid } = school as Place;
    const doubt = asOf <= this.gate.now() - FRESH;
    const end = addDays(start, DAYS - 1);
    const missing = old === undefined ? [] : [this.sayFrom({ at: asOf, old })];
    const groupsAt = old === undefined && { groupsAt: asOf };
    if (!groups.length) return { at: asOf, until: end, groups: [{ name: "", days: [] }], of: 1, undated: false, missing, ...groupsAt, language };
    const found: (AromiGroup & { at: number })[] = [];
    let failed: Tell | undefined;
    let undated = false;
    for (const asked of groups.slice(0, MOST_GROUPS)) {
      const name = cut(tidy(asked.Name), 60);
      // All of it: one that has changed can still have the id that it had
      const key = createHash("sha256").update(JSON.stringify(asked)).digest("base64url");
      try {
        const one = await this.gate.keep<OneMenu>(
          kitchen,
          this.gate.named("menu", school.id, key, start, language),
          async () => {
            const at = this.gate.now();
            return { at, ...(await this.gate.ask(kitchen, this.url(language, "Common/Restaurant/RestaurantMeals", { Id: guid, StartDate: start, EndDate: end }), daysOf, { body: { ...asked, SuitabilityDietIds: [] }, school: school.id, doubt })) };
          },
          ({ days, lost }) => (days.length && !lost && !days.some((d) => d.unread) ? FRESH : HOUR),
        );
        if (one.lost) missing.push(`${one.lost} ${one.lost === 1 ? "day" : "days"} in the kitchen's data couldn't be read, and it isn't known which.`);
        undated ||= one.lost > 0;
        found.push({ name, asked, key, days: one.days, at: one.at });
      } catch (err) {
        if (!(err instanceof Tell)) throw err;
        failed ??= err;
        missing.push(`The menu for ${name} is missing: ${err.message}`);
      }
    }
    if (!found.length) throw failed!;
    if (groups.length > MOST_GROUPS) missing.push(`This school has ${groups.length} groups, and only the first ${MOST_GROUPS} are here.`);
    // One at a time, and a second group with the same diets costs nothing
    for (const group of found) group.codes = await this.legend(group.asked, language);
    return { at: Math.min(...found.map((g) => g.at)), until: end, groups: found, of: groups.length, undated: undated || failed !== undefined, missing, ...groupsAt, language };
  }

  /** The same letter means something else in another city, and in another language */
  private async legend({ DietGroupId }: DinerGroup, language: Language): Promise<Group["codes"]> {
    const { kitchen } = this.city;
    try {
      const { cultures } = (await this.list()).value;
      const orgcultureid = this.culture(cultures, language);
      const means = await this.gate.keep<Meanings>(
        kitchen,
        `codes ${this.id} ${DietGroupId} ${language}`,
        () => this.gate.ask(kitchen, this.url(language, "Common/Restaurant/Legends", { orgcultureid, DietgroupId: DietGroupId }), (json) => Legend.parse(json).map((l): [string, string] => [tidy(l.Code2 ?? ""), cut(tidy(l.Name ?? ""), 80)]).filter(([code, meaning]) => code && meaning), { body: [null], extra: true }),
        () => 24 * HOUR,
      );
      return { means };
    } catch (err) {
      if (err instanceof Tell) return { why: err.message };
      throw err;
    }
  }
  private culture(cultures: List["cultures"], language: Language): string {
    const id = cultures[language];
    if (!id) throw new Tell(`${this.whose} menu service doesn't have this language any more.`);
    return id;
  }

  async withIngredients(school: School, group: Group, day: DayMenu, meal: Meal, language: Language): Promise<{ at: number; dishes: Dish[] }> {
    const { kitchen } = this.city;
    const { cultures } = (await this.list()).value;
    const { offset } = day as AromiDay;
    const { id } = meal as AromiMeal;
    const { asked, key } = group as AromiGroup;
    const { at, list } = await this.gate.keep(
      kitchen,
      this.gate.named("ingredients", school.id, key, day.day, id, language),
      async () => ({
        at: this.gate.now(),
        list: await this.gate.ask(
          kitchen,
          this.url(language, "Common/Restaurant/GetRestaurentMealNutrients", { Id: (school as Place).guid, StartDateOffset: offset, EndDateOffset: offset, orgCultureId: this.culture(cultures, language), showNutritional: "true", mealId: id }),
          (json) => Ingredients.parse(json).map((i) => ({ name: cut(tidy(i.Dish), 150), ingredients: tidy(i.IngredientName ?? "") })),
          { body: { ...asked, SuitabilityDietIds: [] }, extra: true },
        ),
      }),
      () => FRESH,
    );
    return { at, dishes: join(meal.dishes, list) };
  }
}

export const aromi = (gate: Gate): Source[] => CITIES.map((city) => new Aromi(city, gate));
