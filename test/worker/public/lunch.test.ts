/** What's only this project's in its public server: the same tools and answers as a person's own, but only the recipes that may be passed on to everyone. */
import type { Client } from "@modelcontextprotocol/client";
import { expect, test } from "vitest";
import about from "../../../public.json" with { type: "json" };
import { HOSTS } from "../../../src/data/gate.ts";
import { addDays, dateOf, mondayOf } from "../../../src/when.ts";
import { FOODS } from "../../emulator/kitchens.ts";
import { CGI, HELSINKI, KAAREA, MEALDOO, NUORTEN, PALMIA, PALVELUKESKUS } from "../../emulator/hosts.ts";
import { call, computer } from "../../support/computer.ts";
import { publicServer } from "../../support/public.ts";
import { program } from "../../support/setup.ts";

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
  // This moment isn't the same for both on a slow computer
  for (const [name, args] of questions) all.push((await call(client, name, args)).replace(/\b(read|after) \d\d:\d\d/g, "$1"));
  return all;
};

test("has the same tools as a person's own server, and gives the same answers", async () => {
  const [here, at] = [await computer(), await publicServer()];
  const [mine, theirs] = [await here.assistant(), await at.assistant()];
  expect((await theirs.listTools()).tools).toEqual((await mine.listTools()).tools);
  expect(theirs.getInstructions()).toBe(mine.getInstructions());
  const all = await answers(theirs);
  expect(all).toEqual(await answers(mine));
  expect(all.filter((text) => text.includes("Linssipata"))).toHaveLength(5);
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
  const { cooked } = at.hosts;
  at.hosts.cooked = (day, where, group) => (group.startsWith("spring") ? cooked(day, where, group)?.map(() => [FOODS.lentil]) : undefined);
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
