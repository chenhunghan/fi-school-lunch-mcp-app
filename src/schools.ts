/** Finding a school by what people type: "Munkkivuori" for "Munkkivuoren ala-asteen koulu". */

/** Only what's needed of a school, also of one whose kitchen isn't here */
export interface Named {
  name: string;
  city: string;
  street?: string;
  building?: string;
  level?: string;
  also?: string[];
  old?: string;
}

/** Without capitals, and without the marks on letters, which lists and people leave out */
export const fold = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const wordsOf = (text: string): string[] => fold(text).match(/[\p{L}\p{N}]+/gu) ?? [];

/** Swedish names of the cities. The lists have the Finnish ones */
const CITIES: Record<string, string> = { helsinki: "helsingfors", espoo: "esbo", vantaa: "vanda", kauniainen: "grankulla", hameenlinna: "tavastehus", jarvenpaa: "traskanda" };
const cityWords = (city: string): string[] => wordsOf(city).flatMap((word) => [word, CITIES[word] ?? word]);
/** Around a city's name: "Espoo, Finland", "i Esbo" */
const AROUND = new Set(["finland", "suomi", "fi", "i", "in", "city", "of", "the", "kaupunki", "kaupungin", "stad"]);
/** "Espoo", "Espoossa", "Helsingin", "Esbo" */
export function isCity(typed: string, city: string): boolean {
  const words = wordsOf(typed).filter((word) => !AROUND.has(word));
  return words.length > 0 && words.every((word) => best(word, cityWords(city)) > 1);
}

/** Say nothing about which school it is */
const FILLER = new Set(["koulu", "koulun", "skola", "skolan", "school", "ja", "och", "and", "the"]);
/** What kind of school: a list may say it in another way, so they put a school first, and never leave one out */
const KIND = new Set([...FILLER, "peruskoulu", "ala", "yla", "aste", "alaaste", "ylaaste", "alakoulu", "ylakoulu", "lukio", "lagstadieskola", "hogstadieskola", "grundskola", "gymnasium", "gymnasiet", "comprehensive", "upper", "lower", "secondary", "classes", "vocational"]);

/** How a Finnish word changes before an ending, beside losing its last letter: "Kannelmäki", "Kannelmäen" */
const CHANGES: [from: RegExp, to: string][] = [
  [/maki$/, "mae"],
  [/joki$/, "joe"],
  [/lahti$/, "lahde"],
  [/ranta$/, "ranna"],
  [/virta$/, "virra"],
  [/lampi$/, "lamme"],
  [/silta$/, "silla"],
  [/lehto$/, "lehdo"],
  [/haka$/, "haa"],
  [/katu$/, "kadu"],
  [/nk([aeiouy])$/, "ng$1"],
  [/nen$/, "s"],
  [/nen$/, "si"],
  [/kangas$/, "kankaa"],
  [/kaupunki$/, "kaupungi"],
  [/(k)k([aeiouy])$/, "$1$2"],
  [/(p)p([aeiouy])$/, "$1$2"],
  [/(t)t([aeiouy])$/, "$1$2"],
];
const changed = (word: string): string[] => CHANGES.filter(([from]) => from.test(word)).map(([from, to]) => word.replace(from, to));
const stemsOf = (word: string): string[] => [word, ...(word.length > 4 ? [word.slice(0, -1)] : []), ...changed(word)];
const endsOtherwise = (word: string, other: string): boolean => stemsOf(word).some((stem) => other.startsWith(stem) && other.length - stem.length <= 3);

/** 3: the same word. 2: the same with another ending. 1.5: that, or a longer name. 1: only its beginning. 0: another word */
function fits(typed: string, word: string): number {
  if (typed === word) return 3;
  if (typed.length < 3) return 0;
  if (endsOtherwise(typed, word)) return 2;
  // "Kuitinmäen" for "Kuitinmäki". A longer name can also be another place: "Lammila" isn't Lammi
  if (word.length > 3 && endsOtherwise(word, typed)) return 1.5;
  // "Pukinmäki" in "Pukinmäenkaaren"
  return [typed, ...changed(typed).filter((stem) => stem.length > 5)].some((stem) => word.startsWith(stem)) ? 1 : 0;
}
const best = (typed: string, words: string[]): number => Math.max(0, ...words.map((word) => fits(typed, word)));
const allWords = (s: Named): string[] => [...[s.name, s.street, s.building, s.level, ...(s.also ?? [])].flatMap((text) => wordsOf(text ?? "")), ...cityWords(s.city)];

/** Whether all of these words are in the school's own, endings aside. */
export const covers = (school: Named, text: string): boolean => wordsOf(text).every((word) => best(word, allWords(school)) > 0);

/** How well a dish's name fits what was typed: 0 when a word is missing. "Keitto" is in "kalakeittoa", which fits less than any beginning */
export function closeness(typed: string, text: string): number {
  const words = wordsOf(typed);
  const own = wordsOf(text);
  return words.length ? Math.min(...words.map((word) => best(word, own) || (word.length > 3 && own.some((o) => o.includes(word)) ? 0.5 : 0))) : 0;
}

/** Whether it's this record's whole name, with nothing after it but the record's own other words */
function isWhole(school: Named, words: string[]): boolean {
  const own = allWords(school);
  return [school.name, ...(school.also ?? [])].map(wordsOf).some((name) => name.every((word, i) => words[i] === word) && words.slice(name.length).every((word) => own.includes(word)));
}

/**
 * The best first. `sure` when it can only be that one: nothing else fits in any
 * way, or it's one record's whole name and no other has all of its words, as
 * another building of the same school has. Asking once too often does no harm,
 * and another school's menu does.
 */
export function look<T extends Named>(all: T[], typed: string): { found: T[]; sure?: T } {
  const words = wordsOf(typed);
  const naming = words.filter((word) => !KIND.has(word));
  const must = naming.length ? naming : words;
  if (!must.length) return { found: [] };
  const found = all
    .map((school) => {
      const own = allWords(school);
      const fits = words.map((word) => ({ filler: FILLER.has(word), must: must.includes(word), fit: best(word, own) }));
      return {
        school,
        fit: Math.min(...fits.filter((f) => f.must).map((f) => f.fit)),
        whole: isWhole(school, words),
        // "Lukio" isn't a guess that may be passed over
        close: fits.every((f) => f.fit > 1 || (f.filler && !f.must)),
        longer: fits.some((f) => f.fit === 1.5),
        kinds: fits.filter((f) => !f.must && f.fit).length,
      };
    })
    .filter((f) => f.fit > 0)
    .sort((a, b) => Number(!!a.school.old) - Number(!!b.school.old) || b.fit - a.fit || b.kinds - a.kinds || a.school.name.localeCompare(b.school.name, "fi"));
  const close = found.filter((f) => f.close);
  const sure = close.length === 1 && !close[0]!.longer && (found.length === 1 || close[0]!.whole) ? close[0] : undefined;
  return { found: found.map((f) => f.school), ...(sure && { sure: sure.school }) };
}
