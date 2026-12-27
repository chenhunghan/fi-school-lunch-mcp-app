/** What the tools say. What's missing comes first, and what a missing code means comes last, so neither is lost when an answer is cut. */
import { type Elsewhere, READ_ON, stillElsewhere } from "./data/elsewhere.ts";
import type { DayMenu, Dish, Group, Language, Meal, Menu, School, Source } from "./data/source.ts";
import { closeness, isCity, look } from "./schools.ts";
import { Tell } from "./tell.ts";
import { cut, MOST_CHARACTERS, own, tidy } from "./text.ts";
import { type Asked, type AskedDays, clock, dateOf, type Day, type Days, daysAsked, eachDay, isWeekend, mondayOf, sayDay, sayDays, sayLongDay, withYear, addDays } from "./when.ts";

const DAY = 86_400_000;
const MOST_SCHOOLS = 20;
/** Each is a request, for one dish's ingredients in one meal */
const MOST_MEALS = 4;
/** So many characters of one dish's ingredients, and fewer when several dishes have to fit into an answer */
const MOST_INGREDIENTS = [6_000, 3_000, 1_500, 700, 300];
/** Compass and Sodexo aside, nobody could list who else cooks */
const OTHERS = "another kitchen may cook there, and this server has only those that it names";
const UNMARKED = "A code that's missing only means that the kitchen didn't mark it. For allergies, ask the school's kitchen.";
const UNSURE = "Recipes and products change: this list isn't a promise.";
const EITHER = "It may be a holiday, or not published yet: the kitchen doesn't say which.";

type Text = string | null | undefined;
interface Everything {
  schools: School[];
  elsewhere: Elsewhere[];
  /** Why the lists aren't whole */
  missing: string[];
  /** Whether a whole list is missing, so that a school could be in it */
  blind: boolean;
}
type Found = { source: Source; school: School; missing: string[] } | { text: string };

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const lines = (...all: (string | undefined | false)[]): string => all.filter((line) => line !== undefined && line !== false).join("\n");
const notAll = (missing: string[]): string | undefined => (missing.length ? `NOT ALL: ${missing.join(" ")}` : undefined);
const nameOf = ({ name, level, city }: School): string => [name, level, city].filter(Boolean).join(", ");
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

const dayOf = (group: Group, day: Day): DayMenu | undefined => group.days.find((d) => d.day === day);
/** What's cooked on this day, if anything */
const mealsOn = (group: Group, day: Day): Meal[] => dayOf(group, day)?.meals ?? [];
/** Told once: the same dishes, whose codes mean the same */
const alike = (a: Group, b: Group, days: Day[]): boolean => same(a.codes, b.codes) && days.every((day) => same(mealsOn(a, day), mealsOn(b, day)) && dayOf(a, day)?.unread === dayOf(b, day)?.unread);
const BEFORE = ", which this school had before";
const isOne = (days: Day[]): string => (days.length === 1 ? "is" : "are");

/** Helsinki calls both lunches "Lounas", one of them with a full stop */
function numbered(meals: Meal[]): Meal[] {
  const names = meals.map((m) => m.name.replace(/\.$/, "").trim());
  return meals.map((m, i) => ({ ...m, name: names.filter((n) => n === names[i]).length > 1 ? `${names[i]} ${names.slice(0, i + 1).filter((n) => n === names[i]).length}` : m.name }));
}

const sayDish = ({ name, codes, labels }: Dish): string => [name, codes.length && `[${codes.join(", ")}]`, ...labels.map((l) => own(l, 300))].filter(Boolean).join(" ");
const sayMeals = (meals: Meal[]): string[] => numbered(meals).map((m) => `${m.name}: ${m.dishes.map(sayDish).join(" · ")}`);

/** What the codes of these dishes mean. The kitchen's own words, never a guess from the letter */
function explain(source: Source, eaten: { group: Group; dishes: Dish[] }[]): string | undefined {
  const legends: { codes: Group["codes"]; names: string[]; dishes: Dish[] }[] = [];
  for (const { group, dishes } of eaten.filter((e) => e.dishes.length)) {
    const one = legends.find((l) => same(l.codes, group.codes));
    if (!one) legends.push({ codes: group.codes, names: [group.name], dishes: [...dishes] });
    else {
      if (!one.names.includes(group.name)) one.names.push(group.name);
      one.dishes.push(...dishes);
    }
  }
  return lines(...legends.map(({ codes, names, dishes }) => {
    const text = meanings(source, codes, dishes);
    return text && legends.length > 1 ? `For ${names.join(" and ")}: ${text}` : text;
  })) || undefined;
}
function meanings(source: Source, codes: Group["codes"], dishes: Dish[]): string | undefined {
  const used = [...new Set(dishes.flatMap((d) => d.codes))];
  if (!codes || !used.length) return undefined;
  if ("why" in codes) return `What the codes mean couldn't be looked up: ${codes.why}`;
  const means = new Map(codes.means);
  return `In ${source.whose} menus a code names a diet that the kitchen marks the dish for: ${used.map((code) => `${code} = ${means.get(code) ?? "meaning not known"}`).join(", ")}.`;
}

export class Answers {
  private sources: Source[];
  private now: () => number;

  constructor(sources: Source[], now: () => number = Date.now) {
    this.sources = sources;
    this.now = now;
  }
  private today = (): Day => dateOf(this.now());

  // Schools

  async schools({ name, city }: { name?: Text; city?: Text }): Promise<string> {
    const typed = tidy(name ?? "");
    const where = tidy(city ?? "");
    const all = await this.lists(where);
    if (where && !all.schools.length) {
      if (all.blind) return lines(notAll(all.missing), `No school in ${cut(where, 40)} was found in the other lists.`);
      return `This server has no schools in ${cut(where, 40)}: ${OTHERS}. Without a city, this tool says where it has some.`;
    }
    if (typed) return this.choice(all, typed);
    if (!where) return this.overview(all);
    return lines(notAll(all.missing), `${count(all.schools.length, "school")} in ${cut(where, 40)}. Look for one by its name.`, ...this.rows(all.schools));
  }

  /** Every kitchen's list, or those with this city. One that fails is named, and the others still answer. */
  private async lists(city = ""): Promise<Everything> {
    const asked = this.sources.filter((s) => !city || !s.cities || s.cities.some((c) => isCity(city, c)));
    const all = await Promise.all(
      asked.map((source) =>
        source.schools().then(
          (list) => ({ ...list, failed: false }),
          (err: unknown) => {
            if (err instanceof Tell) return { schools: [], missing: [err.message], failed: true };
            throw err;
          },
        ),
      ),
    );
    const schools = all.flatMap((l) => l.schools);
    const here = <T extends { city: string }>(some: T[]): T[] => (city ? some.filter((s) => isCity(city, s.city)) : some);
    return { schools: here(schools), elsewhere: here(stillElsewhere(schools)), missing: [...new Set(all.flatMap((l) => l.missing))], blind: all.some((l) => l.failed) };
  }

  private rows(schools: School[]): string[] {
    const more = schools.length - MOST_SCHOOLS;
    return [
      ...schools.slice(0, MOST_SCHOOLS).map((s) => `- ${[s.name, s.level].filter(Boolean).join(", ")}${s.street ? ` (${s.street})` : ""} · ${s.city}, ${s.kitchen}${s.old ? `. ${s.kitchen} hasn't renewed it since ${sayDay(s.old)} ${s.old.slice(0, 4)}: another kitchen may cook there now` : ""} · ${s.id}`),
      ...(more > 0 ? [`${more} more aren't shown. Give more of the name.`] : []),
    ];
  }
  private notHere = (e: Elsewhere): string => `${e.name}${e.building ? ` (${e.building})` : ""}, ${e.city}`;

  private choice(all: Everything, typed: string, start = ""): string {
    const { found } = look(all.schools, typed);
    const others = look(all.elsewhere, typed).found;
    return lines(
      notAll(all.missing),
      start || undefined,
      found.length ? `${count(found.length, "school")} ${found.length === 1 ? "matches" : "match"} ${own(typed, 60, true)}.${found.length > 1 ? " Ask the parent which one, then remember its id." : ""}` : `No school matches ${own(typed, 60, true)} in the lists that this server has${others.length ? "" : `: ${OTHERS}. Try only the beginning of the name, in Finnish or Swedish`}.`,
      ...this.rows(found),
      ...others.slice(0, MOST_SCHOOLS).map((e) => `Not in this server: ${this.notHere(e)}. ${e.kitchen} cooks there: ${e.link}`),
      others.length > 0 && `(Who cooks there is from hel.fi, read on ${READ_ON}.)`,
    );
  }

  private overview({ schools, elsewhere, missing }: Everything): string {
    const cities = [...new Set(schools.map((s) => s.city))].map((city) => {
      const here = schools.filter((s) => s.city === city);
      const by = [...new Set(here.map((s) => s.kitchen))].map((kitchen) => `${here.filter((s) => s.kitchen === kitchen).length} from ${kitchen}`);
      return `- ${city}: ${here[0]!.also ? "one menu for all the city's schools" : by.join(", ")}`;
    });
    return lines(
      notAll(missing),
      "Menus of these schools, counted by building. Look for one by its name.",
      ...cities,
      "Palmia and Kauniainen publish this week and next week, the city kitchens further.",
      `Not in this server: ${[...new Set(elsewhere.map((e) => e.kitchen))].map((kitchen) => `${count(elsewhere.filter((e) => e.kitchen === kitchen).length, "place")} where ${kitchen} cooks`).join(", ")}, in Helsinki. Those are found by name too, with a link.`,
    );
  }

  /** One school from an id or a name, or the text that asks which one. */
  private async find(typed: string): Promise<Found> {
    const asked = tidy(typed);
    const source = this.sources.find((s) => asked.startsWith(`${s.id}:`));
    if (source) {
      const school = (await source.schools()).schools.find((s) => s.id === asked);
      if (school) return { source, school, missing: [] };
      throw new Tell(`That school isn't in ${source.whose} list any more. Look for it again by its name.`);
    }
    const all = await this.lists();
    const { sure } = look<School | Elsewhere>([...all.schools, ...all.elsewhere], asked);
    // It could be in the list that's missing as well
    if (sure && !all.blind) {
      if (!("link" in sure)) return { source: this.sources.find((s) => sure.id.startsWith(`${s.id}:`))!, school: sure, missing: all.missing };
      return { text: lines(notAll(all.missing), `${this.notHere(sure)}: ${sure.kitchen} cooks there, and this server doesn't have its menus. See ${sure.link} (from hel.fi, read on ${READ_ON}).`) };
    }
    const some = look(all.schools, asked).found.length > 0;
    return { text: this.choice(all, asked, some ? "Which school? Give this tool its id." : "") };
  }

  // Menus

  async menu({ school: typed, language, ...asked }: Asked & { school: string; language?: Language | "" | null }): Promise<string> {
    const days = daysAsked(asked, this.now());
    const found = await this.find(typed);
    if ("text" in found) return found.text;
    return this.menuOf(found, days, language || "fi");
  }

  private async menuOf({ source, school, missing: lists }: Exclude<Found, { text: string }>, days: AskedDays, wanted: Language): Promise<string> {
    const window = source.window?.(this.today());
    const outside = window ? this.outside(source, days, window) : [];
    const inside = window ? { from: days.from < window.from ? window.from : days.from, to: days.to > window.to ? window.to : days.to } : days;
    if (inside.from > inside.to) return lines(notAll(lists), `${nameOf(school)}.`, ...outside);
    const menu = await source.menu(school, inside, wanted);
    const known = menu.groups.flatMap((g) => g.days.map((d) => d.day)).sort();
    let list = eachDay(inside);
    let before: Day[] = [];
    if (days.next) {
      const next = known.find((day) => day >= inside.from);
      // Later days weren't asked for, so nothing is known about them
      before = eachDay({ from: inside.from, to: next ?? menu.until }).filter((day) => !isWeekend(day) && day !== next);
      list = next ? [next] : [];
    }

    const say = (list: Day[], rest: Day[]): string => {
      const left = rest.filter((day) => !isWeekend(day) || known.includes(day));
      const groups = menu.groups.filter((g) => !g.before || list.some((day) => dayOf(g, day)));
      // An earlier group's lunch may not be served any more, so what the ones of now have on these days is told too
      const earlier = groups.some((g) => g.before);
      const who = (names: string[], { before }: Group) => (names.some(Boolean) ? `${names.join(" and ")}${before ? BEFORE : earlier ? ", which this school has now" : ""}` : "the school as it is now");
      const eaten = groups.map((group) => ({ group, dishes: list.flatMap((day) => mealsOn(group, day)).flatMap((m) => m.dishes) }));
      const kinds: { names: string[]; group: Group }[] = [];
      for (const group of groups) {
        const one = kinds.find((k) => alike(k.group, group, list));
        if (one) one.names.push(group.name);
        else kinds.push({ names: [group.name], group });
      }
      const alone = kinds.length === 1 && groups.length === menu.of;
      return lines(
        notAll([...(left.length ? [`This menu is too long for one answer: ${sayDays(left)} ${isOne(left)} not shown.${list.length ? " Ask for them on their own." : ""}`] : []), ...lists, ...this.unread(menu, list)]),
        [`${nameOf(school)}.`, alone && groups.length > 1 && eaten.some((e) => e.dishes.length) && `The same for ${groups.map((g) => g.name).join(" and ")}.`, days.moved && "It's the weekend, so this is the coming week.", menu.language !== wanted && "This kitchen has no names in English, so they're in Finnish."].filter(Boolean).join(" "),
        ...outside,
        before.length > 0 && this.without(menu, before),
        ...kinds.flatMap(({ names, group }) => {
          // The next lunch of the ones of now is their own
          const days = this.days(earlier ? { ...menu, groups: menu.groups.filter((g) => !g.before) } : menu, group, list, known);
          return [...(alone || !days.length ? [] : ["", `For ${who(names, group)}:`]), ...days];
        }),
        "",
        explain(source, eaten),
        UNMARKED,
        this.from(source, menu, menu.at, wanted),
      );
    };
    // Whole days only: a dish without its day would look like another day's
    for (let n = list.length; ; n--) {
      const text = say(list.slice(0, n), list.slice(n));
      if (text.length <= MOST_CHARACTERS || !n) return text;
    }
  }

  /** What couldn't be read on these days, and in the menu as a whole */
  private unread({ groups, missing }: Menu, list: Day[]): string[] {
    const here = groups.flatMap((g) => g.days).filter((d) => list.includes(d.day));
    const whole = [...new Set(here.filter((d) => d.unread).map((d) => d.day))].sort();
    const dishes = here.reduce((sum, d) => sum + (d.lost ?? 0), 0);
    return [...(whole.length ? [`${sayDays(whole)} couldn't be read.`] : []), ...(dishes ? [`${count(dishes, "dish", "dishes")} of the asked days couldn't be read.`] : []), ...missing];
  }

  /** Days for which nothing was found, and what that says about them */
  private without({ undated }: Menu, days: Day[], more = ""): string {
    const over = days.filter((day) => day < this.today());
    const others = days.filter((day) => !over.includes(day));
    return [
      over.length && `${sayDays(over)} ${isOne(over)} over, and the kitchen shows no menu for ${over.length === 1 ? "it" : "them"} now.`,
      others.length && (undated ? `Nothing was found for ${sayDays(others)}, and it may be what couldn't be read.` : `No menu is published for ${sayDays(others)}. ${EITHER}`),
    ].filter(Boolean).join(" ") + more;
  }

  /** Days that this kitchen never has now, whatever it cooks */
  private outside(source: Source, asked: Days, window: Days): string[] {
    const days = eachDay(asked).filter((day) => !isWeekend(day) || asked.from === asked.to);
    const over = days.filter((day) => day < window.from);
    const later = Map.groupBy(days.filter((day) => day > window.to), mondayOf);
    return [
      ...(over.length ? [`${source.made} has only this week and next week. ${sayDays(over)} ${over.length === 1 ? "is" : "are"} over.`] : []),
      ...(later.size ? [`${source.made} publishes this week and next week only. ${[...later].map(([monday, some]) => `${sayDays(some)} can be asked for from ${sayDay(addDays(monday, -7))} on.`).join(" ")}`] : []),
    ];
  }

  private days(menu: Menu, group: Group, list: Day[], known: Day[]): string[] {
    const cooked = list.filter((day) => mealsOn(group, day).length);
    const unread = list.filter((day) => dayOf(group, day)?.unread);
    // Of an earlier group there are only the days that no other one has
    const without = group.before ? [] : list.filter((day) => !dayOf(group, day));
    const free = without.filter((day) => !isWeekend(day));
    const next = cooked.length ? undefined : known.find((day) => day > list.at(-1)! && menu.groups.some((g) => mealsOn(g, day).length));
    const more = next ? ` The next one is ${sayDay(next)}.` : "";
    return [
      ...(unread.length ? [`The kitchen has something for ${sayDays(unread)}, and it couldn't be read.${free.length ? "" : more}`] : []),
      ...(free.length ? [this.without(menu, free, more)] : without.length && !cooked.length && !unread.length ? [`No school lunch is published for ${sayDays(without)}, a weekend.${more}`] : []),
      ...cooked.flatMap((day) => ["", withYear(day), ...sayMeals(mealsOn(group, day))]),
    ];
  }

  private from(source: Source, { groupsAt }: Menu, at: number, language: Language): string {
    const read = `${clock(at)}${dateOf(at) === this.today() ? "" : ` on ${sayLongDay(dateOf(at))}`}`;
    const isOld = groupsAt !== undefined && groupsAt < this.now() - DAY;
    return `${source.made}, read ${read}${source.page ? `: ${source.page(language)}` : ""}. Menus can change.${isOld ? `\nWhich groups this school has was read on ${sayDay(dateOf(groupsAt))}.` : ""}`;
  }

  // One dish

  async dish({ school: typed, day: asked, dish: named, language }: { school: string; day?: Text; dish: string; language?: Language | "" | null }): Promise<string> {
    const days = daysAsked({ from: asked }, this.now());
    const found = await this.find(typed);
    if ("text" in found) return found.text;
    const { source, school, missing: lists } = found;
    const wanted = language || "fi";
    const window = source.window?.(this.today());
    const outside = window ? this.outside(source, days, window) : [];
    if (outside.length) return lines(notAll(lists), `${nameOf(school)}.`, ...outside);
    const menu = await source.menu(school, days, wanted);
    const known = menu.groups.flatMap((g) => g.days.map((d) => d.day)).sort();
    const day = days.next ? known.find((d) => d >= days.from) : days.from;
    const cooking = menu.groups.flatMap((group) => group.days.filter((d) => d.day === day && d.meals.length).map((d) => ({ group, day: d })));
    if (!day || !cooking.length) return this.menuOf(found, days, wanted);

    // All dishes of that day, each with its group, meal and place in it
    const every = cooking.flatMap(({ group, day: d }) => numbered(d.meals).flatMap((m, i) => m.dishes.map((dish, n) => ({ group, day: d, meal: d.meals[i]!, called: m.name, dish, n, fit: closeness(named, dish.name) }))));
    const names = [...new Set(every.map((e) => e.dish.name))];
    // The name itself, or else all that begin with it, or else all that have it somewhere
    const right = [3, 1, 0.5].map((least) => every.filter((e) => e.fit >= least)).find((some) => some.length) ?? [];
    const missing = [...lists, ...this.unread(menu, [day])];
    // On one day they're all earlier groups, or none is
    const earlier = cooking.filter(({ group }) => group.before).map(({ group }) => group.name);
    if (!right.length) return lines(notAll(missing), `No dish matches ${own(tidy(named), 60, true)} on ${sayDay(day)}. That day has${earlier.length ? `, for ${earlier.join(" and ")}${BEFORE}` : ""}: ${names.join(", ")}.`);

    const meals = [...new Set(right.map((e) => e.meal))];
    if (meals.length > MOST_MEALS) missing.push(`It's in ${meals.length} meals, and only ${MOST_MEALS} were looked at.`);
    const told: { dish: Dish; group: Group; called: string[] }[] = [];
    let at = menu.at;
    for (const meal of meals.slice(0, MOST_MEALS)) {
      const mine = right.filter((e) => e.meal === meal);
      const { at: read, dishes } = await source.withIngredients(school, mine[0]!.group, mine[0]!.day, meal, wanted);
      at = Math.min(at, read);
      for (const { n, called, group } of mine) {
        const dish = dishes[n]!;
        const place = menu.groups.length > 1 ? `${called} (${group.name}${group.before ? BEFORE : ""})` : called;
        const before = told.find((t) => same(t.dish, dish) && same(t.group.codes, group.codes));
        if (!before) told.push({ dish, group, called: [place] });
        else if (!before.called.includes(place)) before.called.push(place);
      }
    }

    const say = (most: number, shown: number): string => {
      const here = told.slice(0, shown);
      const long = [...new Set(here.filter(({ dish }) => [dish.ingredients ?? "", ...(dish.unsure ?? [])].some((text) => text.length > most)).map((t) => t.dish.name))];
      const unsure = [...new Map(here.flatMap(({ dish }) => (dish.unsure ? [[JSON.stringify([dish.name, dish.unsure]), { name: dish.name, lists: dish.unsure }] as const] : []))).values()];
      return lines(
        notAll([
          ...(long.length ? [`The ingredients of ${long.join(" and ")} are too long for this answer. Their end is missing, and it can have allergens in it.`] : []),
          ...(told.length > shown ? [`${count(told.length - shown, "more dish", "more dishes")} of that name ${told.length - shown === 1 ? "doesn't" : "don't"} fit into this answer. Give more of the name.`] : []),
          ...missing,
        ]),
        `${[...new Set(here.map((t) => t.dish.name))].join(", ")}, ${withYear(day)}, ${nameOf(school)}.`,
        menu.language !== wanted && "This kitchen has no names in English, so they're in Finnish.",
        ...here.flatMap(({ dish, called }) => [
          "",
          `${sayDish(dish)}, in ${called.join(" and ")}`,
          dish.unsure
            ? "Which ingredients are this dish's can't be told: the kitchen has another number of lists than of dishes with this name."
            : dish.ingredients
              ? `Ingredients, as the kitchen gives them: ${own(dish.ingredients, most)}`
              : dish.ingredients === ""
                ? "The kitchen gives no ingredients for this dish."
                : "The kitchen's list of ingredients doesn't have this dish.",
          dish.allergens?.length ? `Allergens it lists: ${dish.allergens.join(", ")}.` : undefined,
        ]),
        ...unsure.flatMap(({ name, lists: all }) => ["", `The kitchen's ${all.length === 1 ? "list" : "lists"} for a dish named ${name}:`, ...all.map((text) => `- ${text ? own(text, most) : "without ingredients"}`)]),
        "",
        explain(source, here.map(({ group, dish }) => ({ group, dishes: [dish] }))),
        UNSURE,
        UNMARKED,
        this.from(source, menu, at, wanted),
      );
    };
    const fits = MOST_INGREDIENTS.map((most) => say(most, told.length)).find((text) => text.length <= MOST_CHARACTERS);
    if (fits) return fits;
    for (let n = told.length - 1; ; n--) {
      const text = say(MOST_INGREDIENTS.at(-1)!, n);
      if (text.length <= MOST_CHARACTERS || n < 2) return text;
    }
  }
}
