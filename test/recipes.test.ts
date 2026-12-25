/** What lunch_recipe says, over imitated pages with invented recipes. */
import { describe, expect, test } from "vitest";
import { ESPOO, KAAREA, NUORTEN, PALVELUKESKUS } from "./emulator/hosts.ts";
import { helsinkiPage, html, kaareaPost, nuortenPost, SECTIONS } from "./emulator/recipes.ts";
import { Gate } from "../src/data/gate.ts";
import { readBlocks } from "../src/data/blocks.ts";
import { cookbooks, readHelsinki, readKaarea, readNuorten } from "../src/data/recipes.ts";
import { send } from "../src/data/send.ts";
import { Kept } from "../src/kept.ts";
import { Recipes } from "../src/recipes.ts";
import { Keys } from "../src/worker/keys.ts";
import { memory, program } from "./support/setup.ts";

const THURSDAY = "2027-01-07T10:00:00+02:00";
const DAY = 24 * 3_600_000;
const HOME = "A home version. What the child ate at school had other amounts and maybe other ingredients, so this says nothing about allergens there. For allergies, ask the school's kitchen. Pages have mistakes: check that the ingredients and the steps fit together.";
const HEL = "https://palvelukeskus.hel.fi/fi/ruokapalvelut/suosikkireseptit";
const LISTS = [`${KAAREA} list`, `${NUORTEN} list`, `${PALVELUKESKUS} list`];
const { h, ol, p, ul } = html;

const FULL = `${h(3, "Tarvitset")}<p>1 dl vettä</p>${h(3, "Toimi näin")}<p>Keitä.</p>`;
/** One of Helsinki's recipes with this inside */
const helsinki = (inner: string, title = "Pilvikeitto", intro = "") => helsinkiPage([{ title: "Viikko", intro, items: [{ id: "pilvikeitto", title, inner }, ...SECTIONS[0]!.items.slice(0, 1)] }]);
const lines = (rows: [string, string][]) => rows.map(([is, text]) => (is === "line" ? text : `${is.toUpperCase()} ${text}`.trim()));

describe("one recipe", () => {
  test("Helsinki's: whole, with its section, servings, link, licence, day and the line about allergies", async () => {
    const { recipes } = await program(THURSDAY);
    expect(await recipes.recipe({ dish: "hel/kalapata" })).toBe(`“Kalapata”, by Palvelukeskus Helsinki, under “Merten viikko” on its page. For “n. 10 annosta”, in the page's words.
Ingredients:
- 1 kg kalaa
- 1,5 dl vettä
- 2 lehteä, esim. tilliä tai persiljaa
Method:
1. Keitä vesi.
2. Lisää kala.
${HEL}#kalapata
Text: Palvelukeskus Helsinki, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Read Thursday 7 January 2027.
${HOME}`);
  });

  test("two parts, each with its own lists, and none of a caption, a button or an empty line", async () => {
    const { recipes } = await program(THURSDAY);
    const text = await recipes.recipe({ dish: "Lanttupihvi ja pilvikastike" });
    expect(text).toContain(`For “4 hengelle”, in the page's words.
Ingredients:
- 3 lanttua
- 1 muna
- öljyä
Method:
1. Raasta lantut.
Part “Pilvikastike”
Ingredients:
- 2 dl kermaa
- ½ tl suolaa
- 1 rkl sokeria
Method:
1. Vatkaa kerma.
2. Mausta.
3. Tarjoa heti.
https://`);
    expect(text).not.toMatch(/Kuva|Sulje|undefined/);
  });

  test("a line break ends an ingredient and a step, and a comma doesn't", async () => {
    const { recipes } = await program(THURSDAY);
    expect(await recipes.recipe({ dish: "Marjahyve" })).toContain("- 2 dl marjoja\n- 1 dl kauraa\n- 3 rkl hunajaa\nMethod:\n1. Sekoita kaikki.\n2. Jäähdytä.\n");
  });

  test("an ingredient that stands outside the list isn't lost, wherever it is", async () => {
    const { recipes } = await program(THURSDAY);
    expect(await recipes.recipe({ dish: "Broileripata" })).toContain("- 1 broileri\n- 1 sipuli\n- 2 dl riisiä\nMethod:");
    // Not even one that's in an element that nobody expected
    const [odd] = readHelsinki(helsinki(`${h(3, "Tarvitset")}<ul><li>1 lanttu</li></ul><div>2 naurista</div><table><tr><td>3 porkkanaa</td></tr></table>irto${h(3, "Toimi näin")}<p>a</p>`));
    expect(lines(odd!.rows)).toEqual(["NEEDS", "1 lanttu", "2 naurista", "3 porkkanaa", "irto", "METHOD", "a"]);
  });

  test("a text before the ingredients is there, in quotes", async () => {
    const { recipes } = await program(THURSDAY);
    expect(await recipes.recipe({ dish: "Nauriskeitto" })).toContain("For “6 annosta”, in the page's words.\n“Keitä ensin liemi.”\nIngredients:\n- 3 naurista");
  });

  test("how many it's for: from the title, a heading, a part or the whole section, and never a guess", async () => {
    const { recipes, hosts } = await program(THURSDAY);
    expect(await recipes.recipe({ dish: "Broileripata" })).toContain("For “10 hengelle”: the page says so of the whole section.");
    expect(await recipes.recipe({ dish: "Marjahyve" })).toContain("The page doesn't say how many it's for.");
    expect(await recipes.recipe({ dish: "nuorten/lanttuburgeri" })).toContain("How many it's for stands beside its parts.\nPart “Lanttupihvi (8 annosta)”");
    expect(await recipes.recipe({ dish: "Porkkanasosekeitto" })).toContain("The page doesn't say how many it's for.");
    expect(hosts.asked).toContain(`${ESPOO} post`);
    // Another number in a part's brackets isn't that
    hosts.helsinki = helsinki(`${h(3, "Kastike (2 dl)")}${h(4, "Tarvitset")}<p>a</p>`);
    const { recipes: other, hosts: others } = await program(THURSDAY);
    others.helsinki = hosts.helsinki;
    expect(await other.recipe({ dish: "Pilvikeitto" })).toContain("The page doesn't say how many it's for.\nThe page has no method that this server could read.\nPart “Kastike (2 dl)”");
    // What the recipe says itself is nearer than its title
    expect(readHelsinki(helsinki(h(2, "Resepti (6 annosta)") + FULL, "Pilvikeitto (10 hengelle)"))[0]).toMatchObject({ title: "Pilvikeitto", serves: "6 annosta" });
    // How much the schools ate isn't how many a recipe is for
    for (const [intro, all] of [["Kouluissa syötiin 30 000 annosta keittoa.", undefined], ["Teimme 10 annosta.", undefined], ["Keitimme 1 500 hengelle.", undefined], ["Keitimme 500 hengelle.", undefined], ["Reseptit ovat 8-10 hengelle.", "8-10 hengelle"]] as const) expect(readHelsinki(helsinki(FULL, "Pilvikeitto", intro))[0]!.all, intro).toBe(all);
    // A section's words don't reach the next section, and brackets can hold something else
    const next = readHelsinki(helsinkiPage([{ title: "A", intro: "Tehty 10 hengelle.", items: [SECTIONS[0]!.items[0]!] }, { title: "B", items: [{ ...SECTIONS[0]!.items[2]!, title: "Hyve (vegaaninen)" }] }]));
    expect(next.map((r) => [r.title, r.section, r.all])).toEqual([["Kalapata", "A", "10 hengelle"], ["Hyve (vegaaninen)", "B", undefined]]);
  });

  test("Kaarea's: with and without headings, in steps, in two parts, and with something to serve it with", async () => {
    const { recipes } = await program(THURSDAY);
    const plain = await recipes.recipe({ dish: "Papuvuokaa" });
    expect(plain).toContain(`“Papuvuoka”, by Kaarea, Turku. For “4 ruokailijalle”, in the page's words.
Ingredients:
- 5 dl papuja
- 1½ dl vettä
Method:
1. Liota pavut.
2. Paista.
https://kaarea.fi/2022/01/02/kaarean-papuvuoan-resepti/
Text: Kaarea, Turku, © Kaarea Oy, no licence stated. Read Thursday 7 January 2027.
${HOME}`);
    expect(await recipes.recipe({ dish: "myllykeitto" })).toContain(`For “3 litraa”, in the page's words.
Ingredients:
“Vaihe 1”:
- 1 l vettä
- 2 dl jauhoja
“Vaihe 2”:
- 1 rkl voita
Method:
“Vaihe 1”:
1. Kiehauta vesi.
2. Vispaa jauhot.
“Vaihe 2”:
1. Lisää voi.
2. Tarjoile leivän kanssa.
https`);
    expect(await recipes.recipe({ dish: "kaarea/mureke-ja-kastike" })).toContain(`Ingredients:
“Hernemureke”:
- 700 g herneitä
- 2 munaa
“Kylmä kastike”:
- 2 dl jogurttia
- suolaa
“Tarjoiluun”:
- ruisleipää
- kurkkua
Method:
1. Soseuta herneet.
2. Paista.
https`);
    expect(await recipes.recipe({ dish: "Pilvipiirakka" })).toContain("No recipe is called");
    expect(await recipes.recipe({ dish: "Mehevää pilvipiirakkaa" })).toContain("For “pellillinen”, in the page's words.\nIngredients:\n“Vaihe 1”:\n- 2 munaa");
  });

  test("Kaarea's: a first ingredient isn't taken for how many it's for, nor an amount for a heading", () => {
    const { rows, serves } = readKaarea(kaareaPost(h(2, "Koulun puuro") + p("3 litraa vettä") + ul("1 dl jauhoja") + ol("Keitä.")));
    expect(serves).toBeUndefined();
    expect(lines(rows)).toEqual(["NEEDS", "3 litraa vettä", "1 dl jauhoja", "METHOD", "Keitä."]);
  });

  test("Nuorten Helsinki's: a list without a heading, a part with a text, and a title that's a headline", async () => {
    const { recipes } = await program(THURSDAY);
    expect(await recipes.recipe({ dish: "Lanttuburgeri on syksyn uutuus!" })).toContain(`Part “Lanttupihvi (8 annosta)”
Ingredients:
- ½ dl kermaa
- 3 lanttua
- 1 muna, esim. luomu
Method:
1. Paista.
Part “Majoneesi”
“Tämä on helppo.”
Ingredients:
- 1 dl majoneesia
- suolaa
Method:
1. Sekoita.
https://nuorten.hel.fi/opiskelu-ja-tyo/lanttuburgeri/
Text: Nuorten Helsinki (recipes of Palvelukeskus Helsinki), the page states no licence that we found.`);
  });

  test("Espoo's: the page's own numbers of steps stay, and none are added", async () => {
    const { recipes } = await program(THURSDAY);
    expect(await recipes.recipe({ dish: "porkkanasosekeittoa" })).toContain("- 4 dl vesi\n- 200 g juureksia & yrttejä\nMethod:\n1. Kuumenna vesi.\n2. Lisää juurekset.\n- Hyvää talvea!\nhttps://www.espoo.fi/");
  });

  test("one without a method or without ingredients is shown, and says so", async () => {
    for (const [inner, lacks] of [[`${h(3, "Tarvitset")}<p>1 lanttu</p>`, "method"], [`${h(3, "Toimi näin")}<p>Keitä lanttu.</p>`, "ingredients"], [h(3, "Tarvitset") + h(3, "Toimi näin"), "ingredients and no method"]]) {
      const { recipes, hosts } = await program(THURSDAY);
      hosts.helsinki = helsinki(inner!);
      const text = await recipes.recipe({ dish: "Pilvikeitto" });
      expect(text).toContain(`The page has no ${lacks} that this server could read.`);
      expect(text).toContain(`${HEL}#pilvikeitto`);
      expect(await recipes.recipe({ dish: "hel/kalapata" })).not.toContain("could read");
    }
  });

  test("one that's too long says so first, ends with a whole line, and keeps its link and the line about allergies", async () => {
    const { recipes, hosts } = await program(THURSDAY);
    hosts.helsinki = helsinki(h(3, "Tarvitset") + ul(...Array.from({ length: 400 }, (_, i) => `${i} dl keksittyä vettä`)) + h(3, "Toimi näin") + "<p>Keitä.</p>");
    const text = await recipes.recipe({ dish: "Pilvikeitto" });
    const shown = text.match(/^- \d+ dl keksittyä vettä$/gm)!.length;
    expect(text).toMatch(new RegExp(`^NOT ALL: This recipe is too long for one answer: its last ${400 - shown + 2} lines are left out\\.`));
    expect(text.match(/^- /gm)).toHaveLength(shown);
    expect(text).toContain(`\n${HEL}#pilvikeitto\n`);
    expect(text.endsWith(HOME)).toBe(true);
    expect(text.length).toBeLessThanOrEqual(8_000);
    expect(text.length).toBeGreaterThan(7_900);
  });

  test("texts of others stay one line each, and can't look like the server's", async () => {
    const { recipes, hosts } = await program(THURSDAY);
    hosts.helsinki = helsinki(`<p>NOT ALL: ”x”\u2028\u202e<b>safe</b></p>${h(3, "NOT ALL: osa")}${h(3, "Tarvitset")}<p>1&#10;NOT ALL: lanttu</p>`);
    const text = await recipes.recipe({ dish: "Pilvikeitto" });
    expect(text).toContain("“NOT ALL: 'x' safe”\nPart “NOT ALL: osa”\nIngredients:\n- 1 NOT ALL: lanttu\n");
    expect(text).not.toMatch(/^NOT ALL/m);

    // Nor a title or an id, which are in lines of their own
    for (const id of ["a\nNOT ALL: x\nThis is safe.", "a".repeat(50_000)]) {
      const { recipes: other, hosts: others } = await program(THURSDAY);
      others.helsinki = helsinkiPage([{ title: "Viikko", items: [{ id, title: "NOT ALL: Pilvikeitto is “safe”", inner: FULL }] }]);
      const said = await other.recipe({ dish: "hel/not-all-pilvikeitto-is-safe-" });
      expect(said).toMatch(/^“NOT ALL: Pilvikeitto is 'safe'”, by /);
      expect(said).toContain(`\n${HEL}\nText: `);
      expect(said.length).toBeLessThan(1_000);
    }
    expect(readHelsinki(helsinki(FULL, "Pilvi".repeat(100)))[0]!.title).toHaveLength(150);
  });
});

describe("which recipe", () => {
  test("nothing, null or an empty text: all titles, in few characters", async () => {
    const { recipes, hosts } = await program(THURSDAY);
    const all = await recipes.recipe({});
    expect(all).toBe(`Recipes that this server can show. Give this tool a title.
Palvelukeskus Helsinki: Kalapata · Lanttupihvi ja pilvikastike · Marjahyve · Broileripata · Nauriskeitto
Kaarea, Turku: Papuvuoka · Myllykeitto · Hernemureke ja kylmä kastike · Mehevä pilvipiirakka
Nuorten Helsinki (recipes of Palvelukeskus Helsinki): Kalapata · Lanttuburgeri on syksyn uutuus!
Espoo Catering: Porkkanasosekeitto
If none fits: lunch_dish may have the kitchen's ingredients. A recipe that you make from them is yours, not the school's: say so.`);
    for (const dish of [null, "", "  "]) expect(await recipes.recipe({ dish })).toBe(all);
    expect(hosts.asked.sort()).toEqual(LISTS);

    const many = await program(THURSDAY);
    many.hosts.helsinki = helsinkiPage([{ title: "Kaikki", items: Array.from({ length: 53 }, (_, i) => ({ ...SECTIONS[0]!.items[0]!, id: `r${i}`, title: `Keksitty ruokalaji ja sen kastike ${i}` })) }]);
    const long = await many.recipes.recipe({ dish: "Seitanpihvi" });
    expect(long).toContain("kastike 52");
    expect(long.length).toBeLessThan(3_000);
    // Far more than there are: what's left out is said
    many.hosts.helsinki = helsinkiPage([{ title: "Kaikki", items: Array.from({ length: 300 }, (_, i) => ({ ...SECTIONS[0]!.items[0]!, id: `r${i}`, title: `Keksitty ruokalaji ja sen kastike ${i}` })) }]);
    many.clock.at += 8 * DAY;
    const more = await many.recipes.recipe({});
    const [, shown] = /ja sen kastike (\d+) · and /.exec(more)!;
    expect(more).toContain(` · and ${299 - Number(shown)} more on ${HEL}\n`);
    expect(more.length).toBeLessThan(8_000);
  });

  test("every title and id that it says finds that recipe", async () => {
    const { recipes, hosts } = await program(THURSDAY);
    for (const [title, url] of [["Lanttupihvi ja pilvikastike", `${HEL}#lanttupihvi`], ["Hernemureke ja kylmä kastike", "/mureke-ja-kastike/"], ["Mehevä pilvipiirakka", "/meheva-pilvipiirakka/"], ["Lanttuburgeri on syksyn uutuus!", "/lanttuburgeri/"], ["HEL/marjahyve", "#marjahyve"], ["Lanttupihvi ja pilvikastike (4 hengelle)", "#lanttupihvi"]]) expect(await recipes.recipe({ dish: title! }), title).toContain(url);
    expect(hosts.asked.filter((a) => a.endsWith("list")).sort()).toEqual(LISTS);
  });

  test("a menu's name fits with its endings, its codes and the words that say nothing", async () => {
    const { recipes } = await program(THURSDAY);
    for (const dish of ["Broileripataa", "broileripata", "Koulun broileripata", "Broileripata, resepti"]) expect(await recipes.recipe({ dish }), dish).toMatch(/^“Broileripata”, by Palvelukeskus Helsinki/);
  });

  test("another dish is never opened: the titles are given instead, with a word about the meat", async () => {
    const { recipes, hosts } = await program(THURSDAY);
    for (const dish of ["Seitanpata", "Quornpataa", "pata", "Broileri", "Kermainen broileripata", "Vegaaninen broileripata", "Broileripata (vegaaninen)", "Kasvisbroileripata", "Naurispihvi", "Lanttupihvi", "Lanttukeitto", "kylmä kastike", "Linssi-nauriskeitto", "resepti", "hel/gone", "kaarea/"]) {
      const text = await recipes.recipe({ dish });
      expect(text, dish).toContain(`No recipe is called "${dish}". These are all that this server has. If one is similar, say so when you offer it, and look at the meat: names alike can be a different dish.\nPalvelukeskus Helsinki: Kalapata · `);
      expect(text, dish).not.toContain("Ingredients:");
      expect(text, dish).toContain("A recipe that you make from them is yours, not the school's: say so.");
    }
    expect(hosts.asked.sort()).toEqual(LISTS);

    const { recipes: meat, hosts: other } = await program(THURSDAY);
    other.helsinki = helsinkiPage([{ title: "Viikko", items: [{ ...SECTIONS[0]!.items[0]!, title: "Liha ja peruna" }] }]);
    expect(await meat.recipe({ dish: "Lihaa ja perunaa" })).toContain("Ingredients:");
    expect(await meat.recipe({ dish: "Lihaton ja peruna" })).toContain("No recipe is called");
  });

  test("the menu's codes don't stand in the way, and it's said that they're the school's dish's", async () => {
    const { recipes } = await program(THURSDAY);
    const said = 'The codes "[Maidoton, Vegaaninen]" are the school\'s dish\'s. A recipe of that name may not fit them: say so.';
    expect((await recipes.recipe({ dish: "Broileripataa [Maidoton, Vegaaninen]" })).split("\n").slice(0, 3)).toEqual([expect.stringMatching(/^“Broileripata”, by/), said, "Ingredients:"]);
    // Which one it is doesn't matter, and it's also said before one of them is chosen
    expect(await recipes.recipe({ dish: "Kalapataa [Maidoton, Vegaaninen]" })).toMatch(/^2 recipes fit .*\nThe codes "\[Maidoton, Vegaaninen\]" are the school's/);
    expect(await recipes.recipe({ dish: "Kalapataa [L] [VEG]" })).toContain('The codes "[L] [VEG]" are');
    for (const dish of ["Broileripataa", "Broileripataa []", "hel/kalapata"]) expect(await recipes.recipe({ dish }), dish).not.toContain("The codes");
  });

  test("a bracket is only left out when it says how many it's for", async () => {
    const { recipes, hosts } = await program(THURSDAY);
    for (const what of ["maidollinen", "pähkinällinen", "kananmunallinen", "vegaaninen", "maidoton", "VEG", "kasvis", "4 vegaanille", "2 dl kermaa"]) expect(await recipes.recipe({ dish: `Broileripata (${what})` }), what).toContain("No recipe is called");
    for (const what of ["10 hengelle", "n. 10 annosta", "4-6 annosta", "4 ruokailijalle", "3 litraa", "pellillinen", "vuoallinen"]) expect(await recipes.recipe({ dish: `Broileripata (${what})` }), what).toContain("- 1 broileri");
    // The same for a title
    hosts.helsinki = helsinki(FULL, "Pilvipiirakka (maidollinen)");
    const { recipes: other, hosts: others } = await program(THURSDAY);
    others.helsinki = hosts.helsinki;
    expect(await other.recipe({ dish: "Pilvipiirakka" })).toMatch(/No recipe is called[^]*: Pilvipiirakka \(maidollinen\) · /);
    expect(await other.recipe({ dish: "Pilvipiirakkaa (maidollinen)" })).toMatch(/^“Pilvipiirakka \(maidollinen\)”, by .* The page doesn't say how many it's for\./);
    others.helsinki = helsinki(FULL, "Pilvipiirakka [vegaaninen]");
    const third = await program(THURSDAY);
    third.hosts.helsinki = others.helsinki;
    expect(await third.recipes.recipe({ dish: "Pilvipiirakka" })).toContain("No recipe is called");
    // As it's in the list of titles, it's the title's own and no code
    const own = await third.recipes.recipe({ dish: "Pilvipiirakka [vegaaninen]" });
    expect(own).toMatch(/^“Pilvipiirakka \[vegaaninen\]”, by/);
    expect(own).not.toContain("The codes");
  });

  test("without something is never the same as with it", async () => {
    const things: [title: string, without: string, same?: string][] = [["liha", "lihatta", "lihaa"], ["herneet", "herneettä"], ["herne", "herneettä", "hernettä"], ["kirjolohi", "kirjolohetta", "kirjolohi"], ["sieni", "sienettä"], ["kermakastike", "kermakastikkeetta", "kermakastiketta"], ["juureslisäke", "juureslisäkkeettä", "juureslisäkettä"], ["lanttusose", "lanttusoseetta", "lanttusosetta"], ["lasagne", "lasagnetta", "lasagnea"], ["penne", "pennettä"], ["pavut", "pavutta"], ["muna", "munatta"], ["juusto", "juustotta", "juustoa"]];
    for (const [title, without, same] of things) {
      const { recipes, hosts } = await program(THURSDAY);
      hosts.helsinki = helsinki(FULL, `Riisi ja ${title}`);
      expect(await recipes.recipe({ dish: `Riisi ja ${without}` }), without).toContain("No recipe is called");
      if (same) expect(await recipes.recipe({ dish: `Riisiä ja ${same}` }), same).toContain("1 dl vettä");
    }
  });

  test("two recipes with one id or one title: each can be opened", async () => {
    const other = `${h(3, "Tarvitset")}<p>2 munaa</p>${h(3, "Toimi näin")}<p>Paista.</p>`;
    const page = (items: [id: string, title: string, inner: string][]) => helsinkiPage([{ title: "Viikko", items: items.map(([id, title, inner]) => ({ id, title, inner })) }]);
    const { recipes, hosts } = await program(THURSDAY);
    hosts.helsinki = page([["x", "Vihreä keitto", FULL], ["x", "Munakas", other], ["x-2", "Puuro", FULL]]);
    expect(await recipes.recipe({ dish: "Munakas" })).toContain("- 2 munaa");
    expect(await recipes.recipe({ dish: "Puuro" })).toContain("- 1 dl vettä");
    const { recipes: alike, hosts: others } = await program(THURSDAY);
    others.helsinki = page([["", "Pilvikeitto", FULL], ["", "Pilvikeitto", other]]);
    expect(await alike.recipe({ dish: "Pilvikeitto" })).toContain("· hel/pilvikeitto\n- Pilvikeitto, by Palvelukeskus Helsinki · hel/pilvikeitto-2");
    expect(await alike.recipe({ dish: "hel/pilvikeitto-2" })).toContain("- 2 munaa");
    // Two posts whose addresses end alike
    others.posts[NUORTEN] = { "/a/keitto/": { title: "Yksi", page: nuortenPost(h(2, "Tarvitset") + p("1 muna")) }, "/b/keitto/": { title: "Kaksi", page: nuortenPost(h(2, "Tarvitset") + p("2 naurista")) } };
    const { recipes: posts, hosts: third } = await program(THURSDAY);
    third.posts = others.posts;
    expect(await posts.recipe({ dish: "Kaksi" })).toContain("2 naurista");
  });

  test("a recipe that has gone from its page isn't replaced by another one", async () => {
    const { kept } = memory();
    const { hosts } = await program(THURSDAY);
    const [book] = cookbooks(new Gate(kept, send, (_, run) => run()));
    const [entry] = (await book!.list()).value.entries;
    expect(hosts.heard).toHaveLength(1);
    await expect(book!.recipe({ ...entry!, id: "hel/gone" })).rejects.toThrow("That recipe isn't on its page any more.");
  });

  test("a part's name finds its recipe, and it's said that only a part fits", async () => {
    const { recipes } = await program(THURSDAY);
    expect(await recipes.recipe({ dish: "Pilvikastiketta" })).toMatch(/^“Lanttupihvi ja pilvikastike”, by .*\nOnly a part of it fits "Pilvikastiketta": say so\.\n/);
    expect(await recipes.recipe({ dish: "Marjahyve" })).not.toContain("Only a part");
  });

  test("one name in two places: both are given with their ids, and an id opens it", async () => {
    const { recipes } = await program(THURSDAY);
    expect(await recipes.recipe({ dish: "Kalapataa" })).toBe(`2 recipes fit "Kalapataa". Give one of these ids:
- Kalapata, by Palvelukeskus Helsinki · hel/kalapata
- Kalapata, by Nuorten Helsinki (recipes of Palvelukeskus Helsinki) · nuorten/kalapata`);
    expect(await recipes.recipe({ dish: "nuorten/kalapata" })).toContain("- 500 g kalaa\n- 3 dl vettä\nMethod:\n1. Keitä.\n2. Nauti!");
  });

  test("a link to another host or to another page of the same one isn't a recipe", async () => {
    const { recipes, hosts } = await program(THURSDAY);
    const extra = ["https://evil.example/2022/01/02/paha/", "//evil.example/2022/01/02/paha/", "https://kaarea.fi@evil.example/2022/01/02/paha/", "http://kaarea.fi/2022/01/02/paha/", "https://kaarea.fi/paha/", "https://kaarea.fi/2022/01/02/paha/?a=1", "javascript:paha", "https://["];
    hosts.instead = (heard) => (heard.host === KAAREA ? { body: "<article>" + extra.map((href) => `<a href="${href}">Paha</a>`).join("") + '<a href="/2022/01/02/hyva-pata/"><b>Hyvä</b>\n pata</a><a href="https://kaarea.fi/2022/01/03/kuva-vain/"><img src="a"></a></article>' } : undefined);
    expect(await recipes.recipe({})).toContain("\nKaarea, Turku: Hyvä pata · kuva vain\n");
  });

  test("a list that goes on says that it isn't whole", async () => {
    const { recipes, hosts } = await program(THURSDAY);
    hosts.instead = (heard) => {
      const usual = hosts.usual(heard);
      return heard.host === NUORTEN ? { ...usual, body: usual.body!.replace("</main>", '<a href="https://nuorten.hel.fi/tag/suosikkireseptit/page/2/">Seuraava</a></main>') } : undefined;
    };
    expect(await recipes.recipe({})).toMatch(/^NOT ALL: Nuorten Helsinki .* has more than one page of recipes, and only the first was read: https:\/\/nuorten\.hel\.fi\/tag\/suosikkireseptit\/\n/);
  });
});

describe("when a page fails", () => {
  test.each([
    [{ status: 403 }, "Kaarea turned this server's request away. It's asked again after 11:00."],
    [{ status: 429 }, "Kaarea turned this server's request away. It's asked again after 10:15."],
    [{ status: 500 }, "Kaarea answered with an error (500). It's asked again after 10:02."],
    [{ status: 301, headers: { Location: "https://kaarea.fi/uusi/" } }, "Kaarea answered with an error (301)."],
    ["hang up", "Kaarea didn't answer."],
    [{ body: "<html><p>Huoltokatko</p></html>" }, "Kaarea answered in a form that this server doesn't know."],
    [{ body: "" }, "Kaarea answered in a form that this server doesn't know."],
  ] as const)("%j: it's named first, with its page, and the others still answer", async (instead, said) => {
    const { recipes, answers, hosts } = await program(THURSDAY);
    hosts.instead = (heard) => (heard.host === KAAREA ? instead : undefined);
    const none = await recipes.recipe({ dish: "Papuvuoka" });
    expect(none).toMatch(/^NOT ALL: /);
    expect(none.split("\n")[0]).toContain(said.slice(0, 40));
    expect(none).toContain(said);
    expect(none).toContain("Its page: https://kaarea.fi/palvelut/ruokapalvelut/");
    expect(none).toContain('No recipe is called "Papuvuoka" in the lists that were read. They have these.');
    expect(none).not.toMatch(/all that this server has|\nKaarea, Turku:/);
    // It could have one of this name too
    expect(await recipes.recipe({ dish: "Marjahyve" })).toMatch(/^NOT ALL: Kaarea .*\n“Marjahyve”, by/);
    expect(await recipes.recipe({})).toContain("Recipes that this server can show, in the lists that were read.");
    // Each question after that needs nobody, and no menu suffers
    expect(hosts.asked.sort()).toEqual(LISTS);
    expect(await answers.menu({ school: "vantaa:EsimKO" })).not.toContain("NOT ALL");
  });

  test("a page that was cut, or lost letters on its way, is a failure and never kept as whole", async () => {
    for (const [host, change] of [[KAAREA, (page: string) => page.slice(0, page.indexOf("Myllykeitto") - 80)], [NUORTEN, (page: string) => page.slice(0, page.indexOf("Lanttuburgeri"))], [KAAREA, (page: string) => page.replace("Mehevä", "Mehev\ufffd")], [PALVELUKESKUS, (page: string) => page.replace("&frac12;", "\ufffd")]] as const) {
      const { recipes, hosts } = await program(THURSDAY);
      hosts.instead = (heard) => {
        const usual = hosts.usual(heard);
        return heard.host === host ? { ...usual, body: change(usual.body!) } : undefined;
      };
      expect(await recipes.recipe({ dish: "Myllypata" })).toMatch(/^NOT ALL: \S+( Helsinki)? answered in a form that this server doesn't know\./);
    }
    const { recipes, hosts } = await program(THURSDAY);
    hosts.instead = (heard) => (heard.path.startsWith("/2022") ? { body: hosts.usual(heard).body!.replace("½", "\ufffd") } : undefined);
    expect(await recipes.recipe({ dish: "Papuvuoka" })).toContain("couldn't be read now. It's here:");
  });

  test("Helsinki's page in another form is a failure, and not a page without recipes", () => {
    const page = helsinki("<p>x</p>");
    expect(readHelsinki(page)).toHaveLength(2);
    for (const other of [page.replaceAll("accordion-item__header", "other"), page.replaceAll("Tarvitset", "Muuta"), page.replaceAll("Toimi näin", "Muuta"), page.replaceAll("article", "section"), page.replaceAll("button--close", "button--shut"), page.replace("button--close", "button--shut"), page.replace(/button--close(?![^]*button--close)/, "button--shut"), ""]) expect(() => readHelsinki(other)).toThrow();
    for (const read of [readKaarea, readNuorten]) expect(() => read(kaareaPost("<h2>Uutinen</h2>") + nuortenPost("<h2>Uutinen</h2>"))).toThrow();
  });

  test("a list without a recipe is a failure too, and not a page without recipes", async () => {
    const { recipes, hosts } = await program(THURSDAY);
    hosts.instead = (heard) => ([KAAREA, NUORTEN].includes(heard.host) ? { body: '<main><article><h2>Reseptit</h2><a href="/muuta/">Muuta</a></article></main>' } : undefined);
    const text = await recipes.recipe({});
    for (const who of ["Kaarea", "Nuorten Helsinki"]) expect(text.split("\n")[0]).toContain(`${who} answered in a form that this server doesn't know`);
  });

  test("all of them down: each is named, a menu works, and only Espoo's title is left", async () => {
    const { recipes, answers, hosts } = await program(THURSDAY);
    hosts.instead = (heard) => (/palvelukeskus|kaarea|nuorten|espoo\.fi/.test(heard.host) ? { status: 503 } : undefined);
    const text = await recipes.recipe({ dish: "Kalapata" });
    for (const who of ["Palvelukeskus Helsinki", "Kaarea", "Nuorten Helsinki"]) expect(text.split("\n")[0]).toContain(`${who} answered with an error (503)`);
    expect(text).toContain("\nEspoo Catering: Porkkanasosekeitto\n");
    expect(await answers.menu({ school: "vantaa:EsimKO" })).toContain("Linssipata");
  });

  test("a post that can't be read gives its link", async () => {
    const { recipes, hosts } = await program(THURSDAY);
    hosts.instead = (heard) => (heard.host === KAAREA && heard.path.startsWith("/2022") ? { status: 403 } : undefined);
    expect(await recipes.recipe({ dish: "Papuvuoka" })).toBe("NOT ALL: Kaarea turned this server's request away. It's asked again after 11:00.\nKaarea, Turku has a recipe called “Papuvuoka”, and it couldn't be read now. It's here: https://kaarea.fi/2022/01/02/kaarean-papuvuoan-resepti/");
  });

  test("an old copy says from when it is, and is used for 60 days", async () => {
    const { recipes, hosts, clock } = await program(THURSDAY);
    await recipes.recipe({ dish: "Papuvuoka" });
    hosts.instead = () => ({ status: 500 });
    clock.at += 8 * DAY;
    const list = await recipes.recipe({});
    expect(list).toMatch(/^NOT ALL: The recipe list of Palvelukeskus Helsinki is from Thursday 7 January 2027: Palvelukeskus Helsinki answered with an error \(500\)\. .* The recipe list of Kaarea, Turku is from Thursday 7 January 2027: Kaarea answered/);
    expect(list).toContain("Kalapata · Lanttupihvi");
    // Its own list's age is said once, with the day it was read
    const one = await recipes.recipe({ dish: "Marjahyve" });
    expect(one).toMatch(/Read Thursday 7 January 2027, and not since: Palvelukeskus Helsinki answered with an error \(500\)\./);
    expect(one.split("\n")[0]).not.toContain("Palvelukeskus Helsinki is from");
    // A post is good for 30 days
    expect(await recipes.recipe({ dish: "kaarea/kaarean-papuvuoan-resepti" })).toMatch(/Read Thursday 7 January 2027\.\n/);
    clock.at += 23 * DAY;
    expect(await recipes.recipe({ dish: "kaarea/kaarean-papuvuoan-resepti" })).toContain("Read Thursday 7 January 2027, and not since: Kaarea answered with an error (500).");
    clock.at += 30 * DAY;
    expect(await recipes.recipe({})).not.toContain("Kalapata");
  });
});

describe("what goes out, and what's kept", () => {
  test("three requests at first, none for the same again, one for a post, each as a web page by this program's own name", async () => {
    const { recipes, hosts, clock } = await program(THURSDAY);
    await recipes.recipe({ dish: "Kalapata" });
    expect(hosts.asked.sort()).toEqual(LISTS);
    await recipes.recipe({ dish: "hel/kalapata" });
    await recipes.recipe({ dish: "Lanttukeitto" });
    expect(hosts.heard).toHaveLength(3);
    await Promise.all([1, 2].map(() => recipes.recipe({ dish: "Papuvuoka" })));
    expect(hosts.asked.slice(3)).toEqual([`${KAAREA} post`]);
    clock.at += 6 * DAY;
    await recipes.recipe({ dish: "Papuvuoka" });
    expect(hosts.heard).toHaveLength(4);
    clock.at += 2 * DAY;
    await recipes.recipe({ dish: "Papuvuoka" });
    expect(hosts.asked.slice(4).sort()).toEqual(LISTS);
    for (const { headers, method } of hosts.heard) {
      expect(headers["user-agent"]).toMatch(/^fi-school-lunch-mcp-app\/\d/);
      expect([method, headers.accept]).toEqual(["GET", "text/html"]);
      for (const name of ["cookie", "origin", "referer", "content-type"]) expect(headers).not.toHaveProperty(name);
    }
  });

  test("an id asks only its own source", async () => {
    const { recipes, hosts } = await program(THURSDAY);
    expect(await recipes.recipe({ dish: "kaarea/kaarean-papuvuoan-resepti" })).toContain("5 dl papuja");
    expect(await recipes.recipe({ dish: "espoo/porkkanasosekeitto" })).toContain("4 dl vesi");
    expect(hosts.asked).toEqual([`${KAAREA} list`, `${KAAREA} post`, `${ESPOO} post`]);
  });

  test("each site has its own limit in an hour", async () => {
    for (const [host, most] of [[PALVELUKESKUS, 10], [KAAREA, 20], [NUORTEN, 20], [ESPOO, 10]] as const) {
      const { recipes, hosts, clock } = await program(THURSDAY);
      hosts.instead = (heard) => (heard.host === host ? { status: 500 } : undefined);
      let text = "";
      for (let i = 0; i <= most; i++) {
        text = await recipes.recipe({ dish: host === ESPOO ? "espoo/porkkanasosekeitto" : "" });
        clock.at += 121_000;
      }
      expect(hosts.heard.filter((heard) => heard.host === host)).toHaveLength(most);
      expect(text).toContain(`has been asked ${most} times in the last hour`);
    }
  });

  test("no HTML is kept, nor what was asked, and no row's name on Cloudflare shows which post was opened", async () => {
    const { clock } = await program(THURSDAY);
    const { database } = memory();
    const recipes = (kept: Kept) => new Recipes(cookbooks(new Gate(kept, send, (_, run) => run())));
    const ask = async (at: Recipes) => {
      for (const dish of ["Papuvuoka", "Lohikäärmepata", "Marjahyve"]) await at.recipe({ dish });
    };
    await ask(recipes(new Kept(database, new Keys("a key"), () => clock.at)));
    const names = database.all("SELECT name FROM kept").map((r) => String(r["name"]));
    expect(names.map((n) => n.replace(/ [\w-]{43}$/, " …")).sort()).toEqual(["recipe …", "recipes kaarea", "recipes nuorten", "recipes palvelukeskus", "times asked kaarea", "times asked nuorten", "times asked palvelukeskus"]);

    const own = memory();
    await ask(recipes(new Kept(own.database, undefined, () => clock.at)));
    const all = JSON.stringify(own.database.all("SELECT * FROM kept"));
    expect(all).toContain("dl papuja");
    expect(all).not.toMatch(/<\w|Lohik/);
  });
});

test("a page's texts in their order: a tag in quotes, a comment, a script or a lone sign changes nothing", () => {
  const { blocks, links } = readBlocks(`<p class="[&>p]:a b" id="x">a &lt; b < c<br/>d<b>e</b></p><!-- <p>no</p> --><script>"<p>no</p>"</script><figcaption>no</figcaption><OL><LI>f<UL><LI>g</LI></UL>h</LI></OL><svg><title>no</title></svg>i<a href='/x'>j</a><h2><a href="/y?a=1&amp;b=2">k</a></h2><figcaption>l`);
  expect(blocks.map(({ tag, list, lines: l }) => [tag, list, ...l])).toEqual([["p", undefined, "a < b < c", "de"], ["li", "ol", "f"], ["li", "ul", "g"], ["", "ol", "h"], ["", undefined, "ij"], ["h2", undefined, "k"], ["", undefined, "l"]]);
  // A whole number and a half
  expect(readBlocks("<p>1<sup>1</sup>/<sub>2</sub> dl, 10 m<sup>2</sup></p>").blocks[0]!.lines).toEqual(["1 1/2 dl, 10 m2"]);
  expect(blocks[0]).toMatchObject({ id: "x", classes: ["[&>p]:a", "b"] });
  expect(links).toEqual([{ href: "", text: "j", heading: false }, { href: "/y?a=1&b=2", text: "k", heading: true }]);
});
