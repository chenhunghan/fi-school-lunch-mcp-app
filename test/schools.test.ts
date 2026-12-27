/** Finding a school by what people type. Names of schools are public. */
import { describe, expect, test } from "vitest";
import type { School } from "../src/data/source.ts";
import { fold, isCity, look } from "../src/schools.ts";
import { ELSEWHERE, stillElsewhere } from "../src/data/elsewhere.ts";

let n = 0;
const school = (name: string, more: Partial<School> = {}): School => ({ id: `x:${n++}`, name, city: "Helsinki", kitchen: "k", ...more });
const LIST = [
  school("Munkkiniemen ala-aste"),
  school("Munkkivuoren ala-asteen koulu", { street: "Raumantie 2, 00350 Helsinki" }),
  school("Kannelmäen peruskoulu, Kannel"),
  school("Ressun lukio"),
  school("Ressun peruskoulu"),
  school("Ressun peruskoulun ja lukion lisätilat R23"),
  school("Hoplaxskolan Haga enheten"),
  school("Hoplaxskolan Kårböle enheten"),
  school("Jokiniemen koulu", { city: "Vantaa", level: "lower classes" }),
  school("Jokiniemen koulu", { city: "Vantaa", level: "upper classes" }),
  school("Ita-Hakkilan koulu", { city: "Vantaa" }),
  school("Tapiolan koulu ja lukio", { city: "Espoo" }),
  school("Pohjois-Tapiolan koulu", { city: "Espoo" }),
  school("Aurinkokiven koulu", { city: "Vantaa" }),
  school("Kalasataman peruskoulu"),
  school("Mårtensdals skola", { city: "Vantaa" }),
  school("Haagan alakoulu (Isonnevantie)"),
];
const found = (name: string) => look(LIST, name).found.map((s) => s.name);
const sure = (name: string) => {
  const it = look(LIST, name).sure;
  return it && [it.name, it.level].filter(Boolean).join(", ");
};

describe("what people type finds it", () => {
  test.each([
    // The list has another ending, or a consonant that changes
    ["Munkkivuori", "Munkkivuoren ala-asteen koulu"],
    ["Kannelmäki", "Kannelmäen peruskoulu, Kannel"],
    ["Aurinkokivi", "Aurinkokiven koulu"],
    ["Kalasatama", "Kalasataman peruskoulu"],
    ["kalasataman koulu", "Kalasataman peruskoulu"],
    ["Haaga", "Haagan alakoulu (Isonnevantie)"],
    // Letters that a list or a person leaves out
    ["Itä-Hakkila", "Ita-Hakkilan koulu"],
    ["Martensdals skola", "Mårtensdals skola"],
    // The street, and an exact name that another one begins with
    ["Munkkivuori Raumantie", "Munkkivuoren ala-asteen koulu"],
    ["Ressun peruskoulun ja lukion lisätilat R23", "Ressun peruskoulun ja lukion lisätilat R23"],
    ["Tapiolan koulu ja lukio", "Tapiolan koulu ja lukio"],
    // The answer's own words
    ["Jokiniemen koulu, upper classes", "Jokiniemen koulu, upper classes"],
    ["Aurinkokivi, Vantaa", "Aurinkokiven koulu"],
  ])("%s", (typed, name) => expect(sure(typed)).toBe(name));

  test.each([
    ["Ressu", 3],
    ["Jokiniemen koulu", 2],
    ["Jokiniemi", 2],
    // One name inside another
    ["Tapiolan koulu", 2],
    ["Hoplaxskolan", 2],
    // A whole name, and another building with all of its words
    ["Ressun lukio", 3],
  ])("%s is one of several, so it isn't sure", (typed, count) => {
    expect(sure(typed)).toBeUndefined();
    expect(found(typed)).toHaveLength(count);
  });

  test("another kind of school than the one that was asked for is found, but isn't sure", () => {
    expect(found("Kalasataman lukio")).toEqual(["Kalasataman peruskoulu"]);
    expect(sure("Kalasataman lukio")).toBeUndefined();
  });

  test("the beginning of a word finds, but is never sure", () => {
    expect(found("Munkki")).toEqual(["Munkkiniemen ala-aste", "Munkkivuoren ala-asteen koulu"]);
    expect(found("Kalasa")).toEqual(["Kalasataman peruskoulu"]);
    expect(sure("Kalasa")).toBeUndefined();
  });

  test("another school's name, a middle of a word, and signs only find nothing", () => {
    for (const name of ["Kulmala", "vuoren", "Ressu Tapiola", "🏠", "…", "ä"]) expect(found(name), name).toEqual([]);
    expect(fold("Åshöjdens  Ylä-aste")).toBe("ashojdens  yla-aste");
  });
});

describe("a name that fits several schools in any way is asked about", () => {
  const KITCHENS = [
    school("Stadin ammattiopisto, Myllypuro"),
    school("Porolahden peruskoulu, Roihuvuori"),
    school("Roihuvuoren ala-aste"),
    school("Pasilan peruskoulu"),
    school("Pasilan peruskoulu, Länsi-Pasila"),
    school("Pasilan peruskoulu, Aurinkokello"),
    school("Kuitinmäki koulu 2", { city: "Espoo" }),
    school("Kuitinmäen koulu 1", { city: "Espoo" }),
    school("Munkkivuoren ala-asteen koulu", { street: "Raumantie 2, 00350 Helsinki" }),
    school("Koskelan ala-asteen koulu Katariina"),
    school("Koskelan ala-aste"),
    school("Lasitehtaan koulu", { city: "Riihimäki", street: "Tehtaankatu 27, 11910 Riihimäki" }),
    school("Tehtaankadun ala-aste"),
    school("Sotungin koulu", { city: "Vantaa" }),
    school("Sotungin lukio", { city: "Vantaa" }),
    school("Kruununhaan yläaste"),
    school("Pukinmäenkaaren peruskoulu"),
    school("Pukinmäenkaaren peruskoulu, Kenttäpolku"),
    school("Haagan peruskoulu"),
    school("Lassilan ala-aste", { street: "Haagantie 1, 00440 Helsinki" }),
  ];
  const all = [...KITCHENS, ...ELSEWHERE];
  test.each([
    // An ending
    ["Myllypuro", ["Stadin ammattiopisto, Myllypuro", "Myllypuron peruskoulu"]],
    ["Roihuvuori", ["Porolahden peruskoulu, Roihuvuori", "Roihuvuoren ala-aste"]],
    ["Pasila", ["Pasilan peruskoulu, Länsi-Pasila", "Pasilan peruskoulu", "Pasilan peruskoulu, Aurinkokello"]],
    ["Kuitinmäki", ["Kuitinmäki koulu 2", "Kuitinmäen koulu 1"]],
    ["Kuitinmäki koulu", ["Kuitinmäki koulu 2", "Kuitinmäen koulu 1"]],
    // The list's one is the word itself, and an ending was typed
    ["Kuitinmäen koulu", ["Kuitinmäen koulu 1", "Kuitinmäki koulu 2"]],
    // Only "koulu" is missing
    ["Munkkivuoren koulu", ["Munkkivuoren ala-asteen koulu", "Munkkivuoren ala-aste"]],
    ["Koskelan koulu", ["Koskelan ala-asteen koulu Katariina", "Koskelan ala-aste"]],
    // A street
    ["Tehtaankatu", ["Lasitehtaan koulu", "Tehtaankadun ala-aste"]],
    ["Haaga", ["Haagan peruskoulu", "Lassilan ala-aste"]],
    // The whole name of one, and another building of the same school
    ["Koskelan ala-aste", ["Koskelan ala-aste", "Koskelan ala-asteen koulu Katariina"]],
    ["Munkkivuoren ala-asteen koulu", ["Munkkivuoren ala-asteen koulu", "Munkkivuoren ala-aste"]],
    ["Sotunki", ["Sotungin koulu", "Sotungin lukio"]],
    ["Pukinmäki", ["Pukinmäenkaaren peruskoulu", "Pukinmäenkaaren peruskoulu, Kenttäpolku"]],
  ])("%s", (typed, names) => {
    const { found, sure } = look(all, typed);
    expect(found.map((s) => s.name).sort()).toEqual([...names].sort());
    expect(sure).toBeUndefined();
  });

  test.each([
    ["Kruununhaka", "Kruununhaan yläaste"],
    ["Pasilan peruskoulu, Länsi-Pasila", "Pasilan peruskoulu, Länsi-Pasila"],
    ["Kuitinmäen koulu 1", "Kuitinmäen koulu 1"],
    ["Munkkivuoren koulu Raumantie", "Munkkivuoren ala-asteen koulu"],
    ["Myllypuron peruskoulu", "Myllypuron peruskoulu"],
  ])("%s is only one", (typed, name) => expect(look(all, typed).sure?.name).toBe(name));
});

test("a longer name than a school's own finds it, and is never sure: it can be another place", () => {
  const all = [school("Lammin koulukeskus", { city: "Hämeenlinna" }), school("Kilon koulu", { city: "Espoo" })];
  for (const [typed, name] of [["Lammila", "Lammin koulukeskus"], ["Kilola koulu", "Kilon koulu"]] as const) {
    const { found, sure } = look(all, typed);
    expect(found.map((s) => s.name), typed).toEqual([name]);
    expect(sure, typed).toBeUndefined();
  }
});

test("a city as people and assistants write it", () => {
  for (const [city, forms] of Object.entries({ Espoo: ["espoo", "Espoo, Finland", "Espoossa", "Espoon", "Esbo", "i Esbo"], Helsinki: ["Helsingin", "Helsingissä", "Helsingfors", "Helsinki, Suomi"], Vantaa: ["Vantaalla", "Vanda", "Vantaan kaupunki"], Kauniainen: ["Kauniaisissa", "Kauniaisten", "Grankulla"], "Riihimäki": ["Riihimäellä"] })) {
    for (const form of forms) expect(isCity(form, city), form).toBe(true);
  }
  for (const [typed, city] of [["Finland", "Espoo"], ["", "Espoo"], ["Vantaa", "Espoo"], ["Tampere, Finland", "Espoo"], ["Hel", "Helsinki"]] as const) expect(isCity(typed, city), typed).toBe(false);
});

describe("schools that this server doesn't have", () => {
  test("are left out as soon as a kitchen's list has that building", () => {
    const names = (live: School[]) => stillElsewhere(live).map((e) => [e.name, e.building].filter(Boolean).join(" / "));
    expect(ELSEWHERE.length).toBeGreaterThan(17);
    expect(names(LIST)).toContain("Munkkivuoren ala-aste / Laajalahdentie");
    expect(names([...LIST, school("Munkkivuoren ala-asteen koulu", { street: "Laajalahdentie 21, Helsinki" })])).not.toContain("Munkkivuoren ala-aste / Laajalahdentie");
    expect(names(LIST)).toContain("Hiidenkiven peruskoulu");
    expect(names([school("Hiidenkiven peruskoulu")])).not.toContain("Hiidenkiven peruskoulu");
    // The main building says nothing about another one
    expect(names([school("Vesalan peruskoulu")])).toContain("Vesalan peruskoulu / Ruuti");
    expect(names([school("Hiidenkiven peruskoulu", { city: "Vantaa" })])).toContain("Hiidenkiven peruskoulu");
  });
});

describe("whatever somebody types", () => {
  test("only the first words are looked at, and then only a whole name is sure, because the others could say that it's another", () => {
    const name = "Ressun peruskoulun ja lukion lisätilat R23";
    expect(sure(name)).toBe(name);
    // As an assistant can copy it from a list
    const long = `${name}, Helsinki, the city's kitchen`;
    expect(found(long)).toEqual([name]);
    expect(sure(long)).toBeUndefined();
    expect(sure("Aurinkokivi, Vantaa")).toBe("Aurinkokiven koulu");
    expect(sure("Aurinkokivi, Vantaa, koulu koulu koulu koulu koulu koulu, ei tämä vaan toinen")).toBeUndefined();
    // Its whole name is another matter, however long
    const nine = "Koulu yksi kaksi kolme neljä viisi kuusi seitsemän kahdeksan";
    expect(look([school(nine), school(`${nine} yhdeksän`)], nine).sure).toBeUndefined();
    expect(look([school(nine), school("Koulu yksi")], nine).sure?.name).toBe(nine);
    // Each of the first eight counts
    expect(found("Tapiolan koulu ja lukio koulu koulu koulu olematon")).toEqual([]);
  });

  test("a search takes a moment, in lists of real size", () => {
    const stems = ["Kannelmäen", "Pukinmäenkaaren", "Laajalahden", "Oulunkylän", "Kuitinmäen", "Malminkartanon", "Hiidenkiven"];
    // New ones each time, as they come out of the storage
    const list = () => Array.from({ length: 400 }, (_, i) => school(`${"BDFGHJKLMNPRST"[i % 14]}${stems[i % 7]!.toLowerCase()} ala-asteen koulu ${i}`, { street: `Keksittykatu ${i}, 00100 Helsinki` }));
    const words = Array.from({ length: 30 }, (_, i) => String.fromCharCode(97 + (i % 26), 97 + ((i * 7) % 26), 97 + ((i * 11) % 26))).join(" ");
    for (const run of [(all: School[]) => look(all, words), (all: School[]) => stillElsewhere(all)]) {
      const lists = Array.from({ length: 40 }, list);
      const before = process.cpuUsage();
      for (const all of lists) run(all);
      // Much more than it takes, and much less than with every word, and every ending found anew
      expect(process.cpuUsage(before).user / 1000).toBeLessThan(1_000);
    }
  });
});
