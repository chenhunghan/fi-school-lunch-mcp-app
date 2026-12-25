/** Home-size recipes that the kitchens publish. What was seen of their pages: docs/sources.md. */
import { fold } from "../schools.ts";
import { Tell } from "../tell.ts";
import { cut } from "../text.ts";
import { type Block, inside, isHeading, type Link, readBlocks } from "./blocks.ts";
import { type Gate, HOSTS, type Listed, ONE_RECIPE, RECIPES } from "./gate.ts";

/**
 * A recipe as its page has it, from top to bottom: "part" begins a part of it, "needs"
 * its ingredients and "method" its steps, "under" is a heading within these, and
 * "line" one ingredient, one step or, before both, a text.
 */
export type Row = [is: "part" | "needs" | "method" | "under" | "line", text: string];
export interface Recipe {
  /** Stays the same as long as the page's address does */
  id: string;
  title: string;
  /** The page's own words for how many it's for, "n. 10 annosta" */
  serves?: string;
  rows: Row[];
}
export interface Entry {
  id: string;
  title: string;
  url: string;
  /** Names of its parts, where the list tells them */
  parts?: string[];
  /** The heading that it's under */
  section?: string;
  /** What the page says of all recipes under that heading */
  all?: string;
}
export interface Entries {
  entries: Entry[];
  /** The list goes on, on a page that isn't read */
  more?: boolean;
}
/** One place that publishes recipes */
export interface Cookbook {
  /** What its ids begin with */
  id: string;
  who: string;
  /** What's known about using its texts */
  licence: string;
  /** The page for people */
  page: string;
  list(): Promise<Listed<Entries>>;
  recipe(entry: Entry): Promise<Listed<Recipe>>;
}

const MOST_NAME = 150;
const NEEDS = new Set(["tarvitset", "tarvitset naita", "raaka-aineet", "ainesosat", "ainekset"]);
const METHOD = new Set(["toimi nain", "tee nain", "valmistus", "valmistusohje", "valmistusohjeet", "ohje", "ohjeet"]);
const wordsIn = (line: string): "needs" | "method" | undefined => {
  const word = fold(line).replace(/[\s:]+$/, "");
  return NEEDS.has(word) ? "needs" : METHOD.has(word) ? "method" : undefined;
};
/** "n. 10 annosta", "4 ruokailijalle", "3 litraa", "pellillinen". Only these words: "maidollinen" and "4 vegaanille" say what kind of dish it is */
const SERVES = /^(?:(?:n\.|noin)?\s*\d[\d\s.,–-]*\s(?:hengelle|henkilölle|ruokailijalle|syöjälle|koululaiselle|oppilaalle|lapselle|aikuiselle|annosta|annos|litraa|palaa|kappaletta|kpl)|(?:uuni)?pellillinen|vuoallinen|kattilallinen|kulhollinen)$/iu;
/** How many a whole section's recipes are for. Not the end of "30 000", nor so many that it's about a school's kitchen */
const ALL_SERVE = /(?<!\d[\s.,]?)\d{1,2}(?:[–-]\d{1,2})? hengelle(?!\p{L})/u;
const ENDS_IN_BRACKETS = /^(.*\S)\s*\(([^()]*)\)$/;
/** A name without the servings in its brackets, and those */
export function withoutServes(name: string): { name: string; serves?: string } {
  const [, before = "", inner = ""] = ENDS_IN_BRACKETS.exec(name) ?? [];
  return SERVES.test(inner) ? { name: before, serves: inner } : { name };
}

interface Way {
  /** Kaarea: first how many it's for, then ingredients, also without a heading. Any heading is within them */
  kaarea?: boolean;
  /** Nuorten Helsinki: a paragraph of so many lines right after a part's name is its ingredients */
  linesAreNeeds?: number;
}

/** Everything in these blocks. Never less than the page has: a line that isn't understood stays where it is. */
function readRows(blocks: Block[], { kaarea = false, linesAreNeeds = Infinity }: Way = {}): Pick<Recipe, "serves" | "rows"> {
  const rows: Row[] = [];
  let serves: string | undefined;
  let mode: "needs" | "method" | undefined;
  const turn = (to: "needs" | "method") => {
    if (mode !== to) rows.push([(mode = to), ""]);
  };
  const hasMethod = blocks.some((b) => b.lines.some((line) => wordsIn(line) === "method"));
  blocks.forEach((block, i) => {
    const [first = ""] = block.lines;
    const next = blocks[i + 1];
    if (kaarea && !mode) {
      if (!i && block.tag === "h2" && !wordsIn(first)) return void (serves = withoutServes(first).serves);
      if (i === 1 && block.lines.length === 1 && SERVES.test(first)) return void (serves = first);
      if (!wordsIn(first)) turn("needs");
    }
    if (kaarea && !hasMethod && block.list === "ol") turn("method");
    if (isHeading(block) && !wordsIn(first)) {
      const heading = block.lines.join(" ");
      const own = /^resepti(?:\s*\((.*)\))?$/i.exec(heading);
      if (own && !serves) return void (serves = own[1]);
      if (own && !own[1]) return;
      if (kaarea) return void rows.push(["under", heading]);
      mode = undefined;
      return void rows.push(["part", heading]);
    }
    const isUnder = kaarea && mode && block.tag === "p" && !block.list && block.lines.length === 1 && !wordsIn(first) && first.length <= 40 && /^\p{L}.*[^.!?]$/u.test(first) && (next?.list || (next?.lines.length ?? 0) > 1);
    if (isUnder) return void rows.push(["under", first]);
    if (!mode && block.lines.length >= linesAreNeeds && rows.at(-1)?.[0] === "part") turn("needs");
    for (const line of block.lines) {
      const word = wordsIn(line);
      if (word) turn(word);
      else rows.push(["line", line]);
    }
  });
  return { rows, ...(serves && { serves }) };
}

/** Whether it has lines under a heading of this kind */
export function has({ rows }: Pick<Recipe, "rows">, what: "needs" | "method"): boolean {
  let mode: string | undefined;
  return rows.some(([is]) => {
    if (is === "line") return mode === what;
    if (is !== "under") mode = is;
    return false;
  });
}

type InPage = Recipe & Pick<Entry, "url" | "section" | "all">;
const IN_HELSINKI = "https://palvelukeskus.hel.fi/fi/ruokapalvelut/suosikkireseptit";
/** Two recipes with one id would be told as one of them */
function newIds(): (id: string) => string {
  const used = new Set<string>();
  return (id) => {
    let own = id;
    for (let n = 2; used.has(own); n++) own = `${id}-${n}`;
    used.add(own);
    return own;
  };
}

/** Helsinki's: all its recipes are on one page, each in a part of it that opens. */
export function readHelsinki(html: string): InPage[] {
  const found: { header: Block; blocks: Block[]; section?: string; all?: string }[] = [];
  let section: string | undefined;
  let all: string | undefined;
  let item: (typeof found)[number] | undefined;
  for (const block of readBlocks(inside(html, "article")).blocks) {
    if (block.classes.includes("accordion-item__header")) {
      if (item) throw new Error("Not closed");
      found.push((item = { header: block, blocks: [], ...(section && { section }), ...(all && { all }) }));
    } else if (block.tag === "button") {
      if (block.classes.includes("accordion-item__button--close")) item = undefined;
    } else if (item) item.blocks.push(block);
    else if (block.tag === "h2") [section, all] = [cut(block.lines.join(" "), MOST_NAME), undefined];
    else all ??= ALL_SERVE.exec(block.lines.join(" "))?.[0];
  }
  // Without its end, a recipe would have the next section in it
  if (item) throw new Error("Not closed");
  const once = newIds();
  const recipes = found.map(({ header, blocks, section: under, all: of }): InPage => {
    const { name, serves } = withoutServes(cut(header.lines.join(" "), MOST_NAME));
    const read = readRows(blocks);
    // Its own count is nearer than its title's
    const link = /^[\w-]{1,100}$/.test(header.id) ? header.id : undefined;
    return { id: once(`hel/${link ?? fold(name).replace(/[^a-z0-9]+/g, "-")}`), url: link ? `${IN_HELSINKI}#${link}` : IN_HELSINKI, title: name, ...(serves && { serves }), ...read, ...(under && { section: under }), ...(of && { all: of }) };
  });
  // A page that's built in another way would otherwise be told as no recipes, or as recipes with nothing in them
  if (!recipes.some((r) => has(r, "needs") && has(r, "method"))) throw new Error("Another form");
  return recipes;
}

function readPost({ blocks }: { blocks: Block[] }, way: Way): Pick<Recipe, "serves" | "rows"> {
  // What's before it introduces the dish
  const start = blocks.findIndex((b) => b.tag === "h2" || b.lines.some(wordsIn));
  const read = readRows(start < 0 ? [] : blocks.slice(start), way);
  if (!has(read, "needs") && !has(read, "method")) throw new Error("Another form");
  return read;
}
export const readKaarea = (html: string) => readPost(readBlocks(inside(html, "article")), { kaarea: true });
export const readNuorten = (html: string) => readPost(readBlocks(inside(html, "main")), { linesAreNeeds: 3 });
export const readEspoo = (html: string) => readPost(readBlocks(inside(html, "main")), {});

/** The links to posts, on the source's own host and of the form that its posts have. */
function entriesOf(id: string, links: Link[], page: string, post: RegExp): Entry[] {
  const entries = new Map<string, { name: string; title: string }>();
  for (const { href, text } of links) {
    const url = URL.canParse(href, page) ? new URL(href, page) : undefined;
    const name = url && url.origin === new URL(page).origin && !url.search && !url.username ? post.exec(url.pathname)?.[1] : undefined;
    if (!url || !name) continue;
    const address = `${url.origin}${url.pathname}`;
    // A picture can lead there too
    if (!entries.get(address)?.title) entries.set(address, { name, title: cut(text, MOST_NAME) });
  }
  if (!entries.size) throw new Error("No recipes");
  const once = newIds();
  return [...entries].map(([url, { name, title }]) => ({ id: once(`${id}/${name}`), title: title || name.replaceAll("-", " "), url }));
}

/** Letters that got lost on the way would be told as they came: "� tl suolaa" for half a spoon */
function whole<T>(read: T): T {
  if (JSON.stringify(read).includes("\ufffd")) throw new Error("Another encoding");
  return read;
}

const NO_LICENCE = "the page states no licence that we found";

export function cookbooks(gate: Gate): Cookbook[] {
  const one = (host: (typeof HOSTS)["kaarea" | "nuorten" | "espoofi"], read: (html: string) => Pick<Recipe, "serves" | "rows">) => ({ id, title, url }: Entry) =>
    gate.list({ ...host, host }, gate.named("recipe", id), () => gate.askPage({ ...host, host }, url, (html) => whole({ id, title, ...read(html) })), ONE_RECIPE);
  const posts = (host: (typeof HOSTS)["kaarea" | "nuorten"], page: string, find: (html: string) => Entries) => () =>
    gate.list({ ...host, host }, `recipes ${host.id}`, () => gate.askPage({ ...host, host }, page, (html) => whole(find(html))), RECIPES);

  const helsinki = { ...HOSTS.palvelukeskus, host: HOSTS.palvelukeskus };
  const all = () => gate.list(helsinki, "recipes palvelukeskus", () => gate.askPage(helsinki, IN_HELSINKI, (html) => whole(readHelsinki(html))), RECIPES);
  const inKaarea = "https://kaarea.fi/palvelut/ruokapalvelut/koulu-ja-paivakotiruokailu/kouluruokareseptit/";
  const inNuorten = "https://nuorten.hel.fi/tag/suosikkireseptit/";
  const inEspoo = "https://www.espoo.fi/fi/tervetuloa-espoo-cateringiin/kovasti-kehuttu-espoo-cateringin-porkkanasosekeitto";

  return [
    {
      id: "hel",
      who: "Palvelukeskus Helsinki",
      licence: "CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)",
      page: IN_HELSINKI,
      async list() {
        const { value, ...rest } = await all();
        return { ...rest, value: { entries: value.map(({ id, title, url, section, all: of, rows }) => ({ id, title, url, parts: rows.flatMap(([is, text]) => (is === "part" ? [text] : [])), ...(section && { section }), ...(of && { all: of }) })) } };
      },
      async recipe({ id }) {
        const { value, ...rest } = await all();
        const found = value.find((r) => r.id === id);
        // Only when the list was read anew in between
        if (!found) throw new Tell("That recipe isn't on its page any more. Ask without a dish for all titles.");
        return { ...rest, value: found };
      },
    },
    {
      id: "kaarea",
      who: "Kaarea, Turku",
      licence: "© Kaarea Oy, no licence stated",
      page: inKaarea,
      list: posts(HOSTS.kaarea, inKaarea, (html) => ({ entries: entriesOf("kaarea", readBlocks(inside(html, "article")).links, inKaarea, /^\/\d{4}\/\d\d\/\d\d\/([^/]+)\/$/) })),
      recipe: one(HOSTS.kaarea, readKaarea),
    },
    {
      id: "nuorten",
      who: "Nuorten Helsinki (recipes of Palvelukeskus Helsinki)",
      licence: NO_LICENCE,
      page: inNuorten,
      list: posts(HOSTS.nuorten, inNuorten, (html) => ({
        entries: entriesOf("nuorten", readBlocks(inside(html, "main")).links.filter((l) => l.heading), inNuorten, /^\/(?!tag\/)(?:[^/]+\/)+([^/]+)\/$/),
        ...(/\/tag\/suosikkireseptit\/page\/\d/.test(html) && { more: true }),
      })),
      recipe: one(HOSTS.nuorten, readNuorten),
    },
    {
      id: "espoo",
      who: "Espoo Catering",
      licence: NO_LICENCE,
      page: inEspoo,
      // The only one that was found, and no list of others
      list: async () => ({ at: gate.now(), value: { entries: [{ id: "espoo/porkkanasosekeitto", title: "Porkkanasosekeitto", url: inEspoo }] } }),
      recipe: one(HOSTS.espoofi, readEspoo),
    },
  ];
}
