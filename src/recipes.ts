/** What lunch_recipe says: one recipe whole, or everything that there is. Never another dish's recipe as this one's. */
import { type Cookbook, type Entry, has, type Recipe, withoutServes } from "./data/recipes.ts";
import type { Listed } from "./data/gate.ts";
import { closeness, fold } from "./schools.ts";
import { Tell } from "./tell.ts";
import { MOST_CHARACTERS, own, tidy } from "./text.ts";
import { dateOf, withYear } from "./when.ts";

/** Of one source's titles */
const MOST_TITLES = 2_200;
const HOME = "A home version. What the child ate at school had other amounts and maybe other ingredients, so this says nothing about allergens there. For allergies, ask the school's kitchen. Pages have mistakes: check that the ingredients and the steps fit together.";
const NO_RECIPE = "If none fits: lunch_dish may have the kitchen's ingredients. A recipe that you make from them is yours, not the school's: say so.";

interface Found {
  book: Cookbook;
  entries: Entry[];
  missing: string[];
}

/** They say nothing about which dish it is */
const FILLER = /(?<!\p{L})(?:koulun|koululaisen|kaarean|resepti|reseptin)(?!\p{L})/giu;
/** "Kastiketta" is "kastike". Only for these words: "kastikkeetta", "lihatta" and "lohetta" are without it */
const PARTITIVE = /(?<=(?:ike|eke|oke|lisake|sose|tayte|(?<!\p{L})herne))tta(?!\p{L})/gu;
/** Other brackets than servings stay: they say what kind of dish it is */
const plain = (name: string): string => fold(withoutServes(name).name.replace(FILLER, " ")).replace(PARTITIVE, "");
/** Those that lunch_menu puts after a name */
const CODES = /\[[^\]]*\]/g;
/** Every word of each is in the other, endings aside: "Seitanpata" isn't "Broileripata", and "Kermainen kalapata" isn't "Kalapata" */
function isSame(typed: string, name: string): boolean {
  if (fold(typed) === fold(name)) return true;
  const [a, b] = [plain(typed), plain(name)];
  return closeness(a, b) >= 2 && closeness(b, a) >= 2;
}

export class Recipes {
  private books: Cookbook[];

  constructor(books: Cookbook[]) {
    this.books = books;
  }

  async recipe({ dish }: { dish?: string | null | undefined }): Promise<string> {
    const asked = tidy(dish ?? "");
    const typed = tidy(asked.replace(CODES, " "));
    const codes = (asked.match(CODES) ?? []).filter((one) => /[\p{L}\p{N}]/u.test(one)).join(" ");
    // Never silently: the school's dish can be the vegan one of two with this name
    const said = codes ? [`The codes ${own(codes, 100, true)} are the school's dish's. A recipe of that name may not fit them: say so.`] : [];
    const book = this.books.find((b) => fold(typed).startsWith(`${b.id}/`));
    if (book) {
      const [list] = await this.lists([book]);
      const entry = list!.entries.find((e) => fold(e.id) === fold(typed));
      if (entry) return this.whole(book, entry, [], said);
    }
    const lists = await this.lists(this.books);
    const missing = lists.flatMap((l) => l.missing);
    const all = lists.flatMap(({ book: of, entries }) => entries.map((entry) => ({ of, entry })));
    // A title can have square brackets of its own
    const titled = codes ? all.filter(({ entry }) => fold(entry.title) === fold(asked)) : [];
    if (titled.length === 1) return this.whole(titled[0]!.of, titled[0]!.entry, missing, []);
    const right = typed ? all.filter(({ entry }) => [entry.title, ...(entry.parts ?? [])].some((name) => isSame(typed, name))) : [];
    const [one] = right;
    if (one && right.length === 1) {
      // What's said of its own list is said with the recipe
      const others = lists.flatMap((l) => (l.book === one.of ? [] : l.missing));
      return this.whole(one.of, one.entry, others, [...said, ...(isSame(typed, one.entry.title) ? [] : [`Only a part of it fits ${own(typed, 60, true)}: say so.`])]);
    }
    if (right.length)
      return [...notAll(missing), `${right.length} recipes fit ${own(typed, 60, true)}. Give one of these ids:`, ...said, ...right.map(({ of, entry }) => `- ${entry.title}, by ${of.who} · ${entry.id}`)].join("\n");
    return [
      ...notAll(missing),
      typed ? `No recipe is called ${own(typed, 60, true)}${missing.length ? " in the lists that were read. They have these" : ". These are all that this server has"}. If one is similar, say so when you offer it, and look at the meat: names alike can be a different dish.` : `Recipes that this server can show${missing.length ? ", in the lists that were read" : ""}. Give this tool a title.`,
      ...lists.filter((l) => l.entries.length).map(titles),
      NO_RECIPE,
    ].join("\n");
  }

  /** One that fails is named, and the others still answer */
  private lists = (books: Cookbook[]): Promise<Found[]> =>
    Promise.all(
      books.map(async (book): Promise<Found> => {
        try {
          const { at, value, old } = await book.list();
          const missing = [...(old ? [`The recipe list of ${book.who} is from ${withYear(dateOf(at))}: ${old}`] : []), ...(value.more ? [`${book.who} has more than one page of recipes, and only the first was read: ${book.page}`] : [])];
          return { book, entries: value.entries, missing };
        } catch (err) {
          if (err instanceof Tell) return { book, entries: [], missing: [`${err.message} Its page: ${book.page}`] };
          throw err;
        }
      }),
    );

  private async whole(book: Cookbook, entry: Entry, missing: string[], said: string[]): Promise<string> {
    let read: Listed<Recipe>;
    try {
      read = await book.recipe(entry);
    } catch (err) {
      if (!(err instanceof Tell)) throw err;
      return [...notAll([err.message, ...missing]), `${book.who} has a recipe called ${own(entry.title, 150)}, and it couldn't be read now. It's here: ${entry.url}`, ...said].join("\n");
    }
    const { value: recipe, at, old } = read;
    const lacks = [!has(recipe, "needs") && "ingredients", !has(recipe, "method") && "method"].filter(Boolean);
    const start = [
      `${own(entry.title, 150)}, by ${book.who}${entry.section ? `, under ${own(entry.section, 150)} on its page` : ""}. ${serves(recipe, entry)}`,
      ...said,
      ...(lacks.length ? [`The page has no ${lacks.join(" and no ")} that this server could read.`] : []),
    ];
    const end = [entry.url, `Text: ${book.who}, ${book.licence}. Read ${withYear(dateOf(at))}${old ? `, and not since: ${old}` : ""}.`, HOME];
    const body = sayRows(recipe);
    // Whole lines only, and what's left out is said first
    const cutShort = (left: number) => [`This recipe is too long for one answer: its last ${left} lines are left out. They're on its page.`, ...missing];
    let [shown, size] = [0, [...notAll(cutShort(body.length)), ...start, ...end].join("\n").length];
    while (shown < body.length && (size += body[shown]!.length + 1) <= MOST_CHARACTERS) shown++;
    return [...notAll(shown < body.length ? cutShort(body.length - shown) : missing), ...start, ...body.slice(0, shown), ...end].join("\n");
  }
}

const notAll = (missing: string[]): string[] => (missing.length ? [`NOT ALL: ${missing.join(" ")}`] : []);

function serves({ serves: said, rows }: Recipe, { all }: Entry): string {
  if (said) return `For ${own(said, 100)}, in the page's words.`;
  if (rows.some(([is, text]) => is === "part" && withoutServes(text).serves)) return "How many it's for stands beside its parts.";
  if (all) return `For ${own(all, 100)}: the page says so of the whole section.`;
  return "The page doesn't say how many it's for.";
}

function titles({ book, entries }: Found): string {
  let [shown, size] = [0, 0];
  while (shown < entries.length && (size += entries[shown]!.title.length + 3) <= MOST_TITLES) shown++;
  const more = entries.length - shown;
  return `${book.who}: ${entries.slice(0, shown).map((e) => e.title).join(" · ")}${more ? ` · and ${more} more on ${book.page}` : ""}`;
}

const NUMBERED = /^\d+[.)]\s/;
function sayRows({ rows }: Recipe): string[] {
  let mode = "";
  let step = 0;
  return rows.map(([is, text], i) => {
    if (is === "line" && mode === "method") {
      // The page's own numbers stay, and then none are added
      if (!step) {
        step = 1;
        for (let n = i; rows[n]?.[0] === "line"; n++) if (NUMBERED.test(rows[n]![1])) step = -1;
      }
      if (step > 0) return `${step++}. ${text}`;
      return NUMBERED.test(text) ? text : `- ${text}`;
    }
    if (is === "line") return mode === "needs" ? `- ${text}` : own(text, text.length);
    step = 0;
    if (is === "under") return `${own(text, 150)}:`;
    mode = is;
    return is === "part" ? `Part ${own(text, 150)}` : is === "needs" ? "Ingredients:" : "Method:";
  });
}
