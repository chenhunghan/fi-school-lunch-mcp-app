/** What every kitchen's reader gives, whatever its data looks like. */
import type { Day, Days } from "../when.ts";

export const LANGUAGES = ["fi", "sv", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

export interface School {
  /** Stays the same, so an assistant can remember it */
  id: string;
  name: string;
  city: string;
  street?: string;
  /** Two schools of Vantaa can have one name, and differ only in this */
  level?: string;
  /** Who cooks there: "the city's kitchen", "Palmia" */
  kitchen: string;
  /** Its kitchen no longer renews it: since when */
  old?: Day;
  /** Other names that people use for it */
  also?: string[];
}

export interface Dish {
  name: string;
  /** As the kitchen wrote them */
  codes: string[];
  /** Other remarks, in the kitchen's words */
  labels: string[];
  /** Empty: the kitchen gives none. Undefined: not looked up, or not found */
  ingredients?: string;
  /** Instead of them: all the lists for dishes of this name, when it can't be told which one is this dish's */
  unsure?: string[];
  allergens?: string[];
}
export interface Meal {
  name: string;
  dishes: Dish[];
}
export interface DayMenu {
  day: Day;
  meals: Meal[];
  /** So many dishes couldn't be read */
  lost?: number;
  /** The kitchen has something for this day, and nothing of it could be read */
  unread?: boolean;
}
export interface Group {
  name: string;
  /** Only days with a menu, or with one that couldn't be read */
  days: DayMenu[];
  /** What the codes mean for this group, or why that isn't known. Undefined when its codes are whole words */
  codes?: { means: Meanings } | { why: string };
  /** The school had it before, and only it has something for these days */
  before?: boolean;
}
export type Meanings = [code: string, meaning: string][];
export interface Menu {
  at: number;
  /** The last day that the kitchen was asked about */
  until: Day;
  /** Several when the kitchen cooks for several groups of one school */
  groups: Group[];
  /** How many groups the school has, also those that couldn't be read */
  of: number;
  /** Some days couldn't be read, and it isn't known which: then no day can be called unpublished */
  undated: boolean;
  /** When it was read which groups the school has, unless `missing` says it */
  groupsAt?: number;
  /** What isn't in it, each a sentence for the person */
  missing: string[];
  /** The one that the names are in, which can be another than the one asked for */
  language: Language;
}

export interface Schools {
  schools: School[];
  /** Why the list isn't whole */
  missing: string[];
}

export interface Source {
  /** What its ids begin with */
  id: string;
  /** "Vantaa's" menus */
  whose: string;
  /** Who made a menu, for its last line */
  made: string;
  /** All that it has schools in. Undefined: only its list tells */
  cities?: string[];
  /** The only days that it publishes, seen from today */
  window?: (today: Day) => Days;
  schools(): Promise<Schools>;
  /** All that's known around these days: more than them, so that the next menu can be found */
  menu(school: School, days: Days, language: Language): Promise<Menu>;
  /** The page for people, where one is known */
  page?: (language: Language) => string;
  /** The same dishes with their ingredients */
  withIngredients(school: School, group: Group, day: DayMenu, meal: Meal, language: Language): Promise<{ at: number; dishes: Dish[] }>;
}
