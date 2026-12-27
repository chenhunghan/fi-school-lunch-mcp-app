/** What's only this project's in its public server: the same tools and answers as a person's own, but only the recipes that may be passed on to everyone. */
import { readFileSync } from "node:fs";
import type { Client } from "@modelcontextprotocol/client";
import { describe, expect, test } from "vitest";
import about from "../../../public.json" with { type: "json" };
import { HOSTS, HOUR } from "../../../src/data/gate.ts";
import { KEPT, serverOver, SOURCES } from "../../../src/public/own.ts";
import { addDays, dateOf, mondayOf } from "../../../src/when.ts";
import { cooked, FOODS } from "../../emulator/kitchens.ts";
import { CGI, FakeHosts, HELSINKI, type Instead, KAAREA, MEALDOO, NUORTEN, PALMIA, PALVELUKESKUS } from "../../emulator/hosts.ts";
import { call, computer } from "../../support/computer.ts";
import { publicServer } from "../../support/public.ts";
import { asking, program } from "../../support/setup.ts";

const WEEK = { when: "next_week" };
const FRIDAY = addDays(mondayOf(dateOf(Date.now())), 11);
const PALMIA_ONE = "palmia:00000001-0000-4000-8000-000000000000";
/** Every kitchen, and a recipe of the one site whose recipes are under an open licence */
const QUESTIONS: [string, Record<string, unknown>][] = [
  ["schools", {}],
  ["schools", { name: "Ylästö" }],
  ["schools", { city: "Tampere" }],
  ["menu", { school: "helsinki:Esim001", ...WEEK }],
  ["menu", { school: "espoo:Mallikoulujalukio", ...WEEK }],
  ["menu", { school: "vantaa:EsimKO", ...WEEK }],
  ["menu", { school: PALMIA_ONE, ...WEEK }],
  ["menu", { school: "kauniainen:koulut", ...WEEK }],
  ["menu", { school: "Munkkivuori" }],
  ["menu", { school: "Ressun lukio", from: FRIDAY }],
  ["dish", { school: "vantaa:EsimKO", dish: "kalapata", day: FRIDAY }],
  ["recipe", { dish: "Marjahyve" }],
  ["recipe", { dish: "Broileripataa" }],
];
const answers = async (client: Client, questions = QUESTIONS) => {
  const all: string[] = [];
  for (const [name, args] of questions) all.push(await call(client, name, args));
  return all;
};

/** The public server's tools, over a storage of their own and a clock that the test moves */
async function open(at: number) {
  const it = await program(new Date(at).toISOString());
  const ask = asking(serverOver(it.gate));
  return {
    ...it,
    ask: (name: string, args: object) => {
      // There are two of them
      process.env["FAKE_HOSTS"] = it.hosts.url;
      return ask(name, args);
    },
  };
}

test("has the same tools as a person's own server, and gives the same answers, but not when something was read", async () => {
  const [here, at] = [await computer(), await publicServer()];
  const [mine, theirs] = [await here.assistant(), await at.assistant()];
  expect((await theirs.listTools()).tools).toEqual((await mine.listTools()).tools);
  expect(theirs.getInstructions()).toBe(mine.getInstructions());
  const all = await answers(theirs);
  expect(all.map((text) => text.replace(", at most 3 hours old", ", read").replace("\nWhich groups this school has can be up to a week old.", ""))).toEqual((await answers(mine)).map((text) => text.replace(/, read \d\d:\d\d/, ", read")));
  for (const text of all) expect(text).not.toMatch(/\d\d:\d\d/);
  expect(all.filter((text) => text.includes("Linssipata"))).toHaveLength(5);
});

describe("nobody learns from an answer when somebody else asked about the same school", () => {
  const NOW = Date.parse("2027-01-14T10:00:00+02:00");
  const MINUTE = 60_000;
  const SCHOOLS = ["helsinki:Esim001", "helsinki:NoGroups", "espoo:Mallikoulujalukio", "vantaa:EsimKO", PALMIA_ONE, "kauniainen:koulut"];
  const ABOUT = SCHOOLS.flatMap((school): [string, object][] => [
    ["menu", { school }],
    ["menu", { school, from: "2027-01-19" }],
    ["menu", { school, ...WEEK, language: "en" }],
    ["menu", { school, from: "2027-02-15" }],
    ["dish", { school, dish: "pata" }],
    ["dish", { school, dish: "Kebab" }],
  ]);
  /** One that somebody has asked about, and one that nobody has */
  async function two(before: number, questions: [string, object][], change: (hosts: FakeHosts) => void = () => undefined) {
    const both = [await open(NOW - before), await open(NOW)] as const;
    for (const { hosts } of both) {
      hosts.restaurants.helsinki.push({ Id: "none", UniqueCode: "NoGroups", Name: "Ryhmätön koulu", type: "Kouluravintolat", groups: [] });
      hosts.cooked = (day) => (day === "2027-01-19" ? undefined : cooked(day));
      change(hosts);
    }
    for (const question of questions) await both[0].ask(...question);
    both[0].clock.at = NOW;
    return both;
  }

  test.each([["a minute", MINUTE], ["an hour", HOUR], ["nearly three hours", 3 * HOUR - MINUTE], ["a day and a half", 36 * HOUR], ["nearly a week", 6.5 * 24 * HOUR]].flatMap(([when, before]) => [[when, "the same", before, ABOUT] as const, [when, "something else", before, SCHOOLS.map((school): [string, object] => ["menu", { school }])] as const]))("%s before, and %s", async (_, __, before, questions) => {
    const [asked, fresh] = await two(before as number, questions);
    for (const [name, args] of ABOUT) {
      const text = await asked.ask(name, args);
      expect(text).toBe(await fresh.ask(name, args));
      expect(text).not.toMatch(/\d\d:\d\d|\bread\b/);
      if (!/Menus can change/.test(text)) expect(text).toMatch(/^No dish matches|publishes this week and next week only/);
      else expect(/, at most 3 hours old[:.][\s\S]*\nWhich groups this school has can be up to a week old\.$/.test(text)).toBe(!/Palmia|Kauniainen/.test(text));
    }
  });

  test.each<[string, Instead | "hang up"]>([["an error", { status: 500 }], ["another error", { status: 404 }], ["another form", { body: "<html>" }], ["silence", "hang up"]])("a minute before, and got %s", async (_, wrong) => {
    const inVantaa = new FakeHosts().restaurants.vantaa.find((r) => r.UniqueCode === "EsimKO")!.Id;
    for (const [question, what] of [
      [["menu", { school: "vantaa:EsimKO" }], (path) => path.includes(inVantaa)],
      [["menu", { school: PALMIA_ONE }], (path) => path.includes(PALMIA_ONE.slice(7))],
      [["menu", { school: "kauniainen:koulut" }], () => true],
      [["menu", { school: "espoo:Mallikoulujalukio" }], (path) => path.includes("Legends")],
      [["dish", { school: "helsinki:Esim001", dish: "Kalapata" }], (path) => path.includes("Nutrients")],
    ] as [[string, object], (path: string) => boolean][]) {
      const [asked, fresh] = await two(MINUTE, [question], (hosts) => (hosts.instead = ({ path }) => (what(path) ? wrong : undefined)));
      asked.hosts.heard = [];
      const text = await asked.ask(...question);
      expect(asked.hosts.heard).toEqual([]);
      expect(text).toBe(await fresh.ask(...question));
      expect(text).toMatch(/(answered (with an error|in a form)|didn't answer).*\. Ask again in 2 minutes\./);
      // Which is true
      asked.clock.at += 2 * MINUTE;
      asked.hosts.instead = () => undefined;
      expect(await asked.ask(...question)).toMatch(/Linssipata|Kalapata/);
    }
  });

  test("but a no, which is for all schools, says until when", async () => {
    const at = await open(NOW);
    at.hosts.instead = () => ({ status: 403 });
    expect(await at.ask("menu", { school: "kauniainen:koulut" })).toBe("Kauniainen's menu service turned this server's request away. It's asked again after 11:00.");
  });

  // This school's weekday for its groups is Tuesday
  test.each([["on that weekday", undefined], ["before a day is called empty", "2027-01-19"]])("not even when its groups can't be read again %s: then only how old they can be is said", async (_, from) => {
    const all = await Promise.all([from ? "2027-01-12T09:00:00+02:00" : "2027-01-07T10:00:00+02:00", from ? "2027-01-13T21:00:00+02:00" : "2027-01-09T23:00:00+02:00"].map(async (first) => {
      const at = await open(Date.parse(first));
      at.hosts.cooked = (day) => (day === "2027-01-19" ? undefined : cooked(day));
      await at.ask("menu", { school: "vantaa:EsimKO" });
      at.clock.at = Date.parse(from ? "2027-01-14T10:00:00+02:00" : "2027-01-12T00:20:00+02:00");
      at.hosts.instead = ({ path }) => (path.includes("DinerGroups") ? { status: 500 } : undefined);
      return at;
    }));
    const [one, other] = [await all[0]!.ask("menu", { school: "vantaa:EsimKO", from }), await all[1]!.ask("menu", { school: "vantaa:EsimKO", from })];
    expect(one).toBe(other);
    expect(one).toMatch(/^NOT ALL: This school's groups can be up to 8 days old: Vantaa's menu service answered with an error \(500\)\. Ask again in 2 minutes\.\n/);
    expect(one).toContain(from ? "Nothing was found for Tue 19 January, and it may be what couldn't be read." : "Linssipata");
    expect(one).not.toMatch(/\d\d:\d\d|up to a week/);
  });

  test("a recipe's day is when the page with all of them was read, once for everybody, and not which one somebody opened", async () => {
    expect(SOURCES.filter((source) => source.alike).map(({ id }) => id)).toEqual(["palvelukeskus"]);
    const at = await open(NOW);
    await at.ask("recipe", { dish: "Marjahyve" });
    at.clock.at += 48 * HOUR;
    for (const dish of ["Marjahyve", "Kalapata"]) expect(await at.ask("recipe", { dish })).toContain("Read Thursday 14 January 2027.");
    expect(at.database.all("SELECT name FROM kept WHERE name LIKE 'recipe%'")).toEqual([{ name: "recipes palvelukeskus" }]);
    expect(at.hosts.heard).toHaveLength(1);
  });
});

test("what's said of how old something can be is true, and not much more than that", async () => {
  // Read just when this school's weekday begins, and never again
  const at = await open(Date.parse("2027-01-05T00:00:00+02:00"));
  const start = at.clock.at;
  const DAY = 24 * HOUR;
  const oldest: Record<string, number> = {};
  const older = (what: string, age: number) => (oldest[what] = Math.max(oldest[what] ?? 0, age));
  await at.ask("menu", { school: "vantaa:EsimKO" });
  at.hosts.instead = ({ path }) => (path.includes("DinerGroups") ? { status: 500 } : undefined);
  for (; at.clock.at < start + 9 * DAY; at.clock.at += 20 * 60_000) {
    const said = /This school's groups can be up to 8 days|Which groups this school has can be up to a week/.exec(await at.ask("menu", { school: "vantaa:EsimKO" }));
    if (said) older(said[0].replace(/.* up to /, ""), (at.clock.at - start) / DAY);
    for (const school of [PALMIA_ONE, "kauniainen:koulut"]) {
      const source = at.sources.find(({ id }) => school.startsWith(id))!;
      const { schools } = await source.schools();
      older(source.id, (at.clock.at - (await source.menu(schools.find(({ id }) => id === school)!, { from: "2027-01-11", to: "2027-01-11" }, "fi")).at) / HOUR);
    }
    const vantaa = at.sources.find(({ id }) => id === "vantaa")!;
    const menu = await vantaa.schools().then(({ schools }) => vantaa.menu(schools.find(({ id }) => id === "vantaa:EsimKO")!, { from: "2027-01-14", to: "2027-01-14" }, "fi")).catch(() => undefined);
    if (menu) older("vantaa", (at.clock.at - menu.at) / HOUR);
  }
  for (const [what, most] of Object.entries({ "a week": 7, "8 days": 8, vantaa: 3, palmia: 3, kauniainen: 3 })) {
    expect(oldest[what], what).toBeLessThanOrEqual(most);
    expect(oldest[what], what).toBeGreaterThan(most - 0.4);
  }
  // public.json says the same
  expect(about.limits.en).toMatch(/ Menus are up to 3 hours old, and the lists of a school's groups up to 8 days\.$/);
  expect(about.limits.fi).toMatch(/ Ruokalistat ovat enintään 3 tuntia vanhoja ja tiedot koulun ruokailuryhmistä enintään 8 päivää\.$/);
});

test("the page and SECURITY.md say what's kept of a school, who sees it, and what others can still find out", () => {
  const security = readFileSync("SECURITY.md", "utf8");
  const says = {
    en: [/3 hours/, /15 days/, /Whoever runs this server can see .*which schools/, /which meals' ingredients/, /not what you typed or who you are/, /A kept answer comes faster/, /when a kitchen can't be asked, only a kept menu is there/, /never who/, /For a week after a school's groups have changed/],
    fi: [/3 tuntia/, /15 päivää/, /Palvelimen ylläpitäjä näkee .*mistä kouluista on kysytty/, /minkä aterioiden ainesosia/, /ei sitä, mitä kirjoitit tai kuka olet/, /Säilytetty vastaus tulee nopeammin/, /kun keittiöltä ei voi kysyä, saatavilla on vain säilytetty ruokalista/, /eivät koskaan sitä, kuka/, /Kun koulun ryhmät ovat vaihtuneet, .*viikon ajan/],
  };
  for (const l of ["en", "fi"] as const) for (const said of says[l]) expect(KEPT[l]).toMatch(said);
  for (const said of [/not when it was read/, /comes faster/, /When a kitchen can't be asked/, /which this school had before/, /but never who/, /can restore what was deleted for up to 30 days/]) expect(security).toMatch(said);
});

test("neither asks nor names the sites whose recipes aren't under an open licence", async () => {
  const at = await publicServer();
  const client = await at.assistant();
  const all = await answers(client, [...QUESTIONS, ["recipe", {}], ...["Kalapata", "Papuvuoka", "Porkkanasosekeitto", "Lanttuburgeri", "Myllykeitto", "Seitanpihvi", "kaarea/kaarean-myllykeiton-resepti", "nuorten/lanttuburgeri", "espoo/porkkanasosekeitto"].map((dish): [string, object] => ["recipe", { dish }])] as [string, Record<string, unknown>][]);
  expect(new Set(at.hosts.heard.map((h) => h.host))).toEqual(new Set([HELSINKI, CGI, PALMIA, MEALDOO, PALVELUKESKUS]));
  const said = [...all, client.getInstructions(), JSON.stringify(await client.listTools()), await (await at.get("/")).text(), await (await at.get("/mcp/server-card")).text()].join("\n");
  // The tool takes an id with one of these names in it, and its answer repeats what was asked
  expect(said.replace(/"(kaarea|nuorten|espoo)\/[\w-]+"/g, "")).not.toMatch(/kaarea|nuorten|espoo catering|www\.espoo\.fi/i);
  // The one that's asked is whose public.json says
  expect(about.sources.filter((s) => s.licence.en.startsWith("CC BY")).map((s) => new URL(s.url).host)).toEqual([PALVELUKESKUS]);
  expect(all.find((text) => text.includes("1 kg kalaa"))).toContain(`https://${PALVELUKESKUS}/`);
});

test("the dearest question that there can be stays well under the 50 requests that Cloudflare allows for it", async () => {
  const at = await program("2027-01-12T08:00:00+02:00");
  const school = "helsinki:Esim001";
  await at.answers.schools({});
  // More groups than are looked at, each with codes of its own, and the dish is in every meal of each
  let term = "autumn";
  at.hosts.instead = ({ path }) => (path.includes("DinerGroups") ? { body: JSON.stringify(Array.from({ length: 9 }, (_, i) => ({ Name: `${term} ${i}`, DinerGroupId: `${term} ${i}`, DietGroupId: `${term} ${i}` }))) } : undefined);
  const { cooked: usual } = at.hosts;
  at.hosts.cooked = (day, where, group) => (group.startsWith("spring") ? usual(day, where, group)?.map(() => [FOODS.lentil]) : undefined);
  at.clock.at += 60 * 60_000;
  await at.answers.menu({ school });
  // The next day, which isn't the one on which this school's groups are read anyway, every list is read again, nothing is on the menus of the groups that were kept, and so they're read again too
  term = "spring";
  at.clock.at += 23.5 * 60 * 60_000;
  at.hosts.heard.length = 0;
  expect(await at.answers.dish({ school: "Esimerkin peruskoulu", dish: "Linssipata" })).toMatch(/9 groups, and only the first 4 are here.* It's in 8 meals, and only 4 were looked at/);
  const asked = Object.fromEntries([...Map.groupBy(at.hosts.asked, (what) => what.replace(/^(espoo|vantaa|palmia) list/, "other lists"))].map(([what, all]) => [what, all.length]));
  expect(asked).toEqual({ "helsinki list": 1, "other lists": 3, "helsinki menus": 8, "helsinki groups": 1, "helsinki codes": 8, "helsinki ingredients": 4 });
  // None is sent twice from the same handler (src/worker/relay.ts)
  expect(at.hosts.heard).toHaveLength(25);
});

test("one caller with many schools leaves a part of a kitchen for the others, also after the server has ended", async () => {
  const at = await publicServer();
  at.hosts.restaurants.helsinki.push(...Array.from({ length: HOSTS.helsinki.most }, (_, i) => ({ Id: `many-${i}`, UniqueCode: `Many${i}`, Name: `Keksitty koulu ${i}`, type: "Kouluravintolat", groups: ["A"] })));
  const menu = (client: Client, i: number) => call(client, "menu", { school: `helsinki:Many${i}`, ...WEEK });
  let greedy = await at.assistant("192.0.2.1");
  const said: string[] = [];
  for (let i = 0; i < HOSTS.helsinki.most / 2; i++) said.push(await menu(greedy, i));
  expect(said[0]).toContain("Linssipata");
  expect(said.at(-1)).toMatch(/^Helsinki's menu service is asked at most 60 times an hour\. Your assistant's internet address, and addresses counted together with yours, have used their share, and the rest is for others\. Ask again after \d\d:\d\d\.$/);
  expect(at.hosts.heard).toHaveLength(HOSTS.helsinki.most / 2);

  await at.evict();
  greedy = await at.assistant("192.0.2.1");
  expect(await menu(greedy, 50)).toContain("have used their share");
  const other = await at.assistant("198.51.100.7");
  expect(await menu(other, 50)).toContain("Linssipata");
  // What somebody has asked for already is there for everyone, and so are the other kitchens
  expect(await menu(greedy, 50)).toContain("Linssipata");
  expect(await call(greedy, "menu", { school: "vantaa:EsimKO", ...WEEK })).toContain("Linssipata");
  for (const host of [KAAREA, NUORTEN]) expect(at.hosts.heard.map((h) => h.host)).not.toContain(host);
});
