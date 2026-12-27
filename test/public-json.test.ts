/** public.json: how the public server describes itself, to its own pages and to whoever lists it. */
import { readFileSync } from "node:fs";
import { Ajv } from "@modelcontextprotocol/server/validators/ajv";
import { describe, expect, test } from "vitest";
import about from "../public.json" with { type: "json" };
import schema from "../public.schema.json" with { type: "json" };
import { fold } from "../src/schools.ts";
import type { FakeHosts, Instead } from "./emulator/hosts.ts";
import { program } from "./support/setup.ts";

const valid = new Ajv({ strict: false }).compile(schema);

test("is as its schema says, which misses nothing", () => {
  expect(valid(about), JSON.stringify(valid.errors)).toBe(true);
  for (const field of schema.required) expect(valid({ ...about, [field]: undefined }), field).toBe(false);
  for (const wrong of [
    { description: { ...about.description, fi: "x".repeat(101) } },
    { description: { en: "Only one language" } },
    { subdomain: "lunch" },
    { examples: { ...about.examples, en: about.examples.en.slice(0, 1) } },
    { sources: [{ ...about.sources[0], licence: undefined }] },
    { search: { needs: [] } },
    { check: { ...about.check, expect: [] } },
  ]) expect(valid({ ...about, ...wrong }), JSON.stringify(wrong)).toBe(false);
});

test("knows nothing of where it's listed, and names no source of recipes without an open licence", () => {
  const text = JSON.stringify(about);
  expect(text).not.toMatch(/mcpapp|kaarea|nuorten|espoo catering|www\.espoo\.fi/i);
  for (const name of ["Compass Group", "Sodexo"]) for (const all of [about.cannot.en, about.cannot.fi]) expect(all.join()).toContain(name);
  // The towns that the README names, and no other
  const readme = readFileSync("README.md", "utf8");
  for (const { fi } of about.places) expect(readme).toContain(fi);
});

test("its own examples fit its words to search by, and other questions about schools don't", () => {
  const found = (question: string) => about.search.needs.every((group) => group.some((word) => fold(question).includes(fold(word))));
  for (const example of [...about.examples.en, ...about.examples.fi, "Mitä koululounaaksi?", "Kouluruuan reseptejä", "Vad blir det till skollunch i Esbo?"]) expect(found(example), example).toBe(true);
  for (const other of ["When does school start?", "Where can I have lunch in Helsinki?", "Wilma-viestit koulusta"]) expect(found(other), other).toBe(false);
});

describe("the question that shows whether it works", () => {
  const { check } = about;
  /** In a program that has asked nothing yet */
  async function answered(now: string, change: (hosts: FakeHosts) => void = () => undefined): Promise<boolean> {
    const { hosts, answers } = await program(now);
    change(hosts);
    const text = await answers.menu(check.arguments).catch((err: Error) => err.message);
    return check.expect.every((said) => text.includes(said));
  }

  test("is a tool's, and names no school", () => {
    expect(check.tool).toBe("lunch_menu");
    expect(check.arguments).toEqual({ school: "kauniainen:koulut" });
  });

  test.each(["2027-01-11T08:00:00+02:00", "2027-01-15T15:00:00+02:00", "2027-01-16T12:00:00+02:00", "2027-01-17T23:30:00+02:00", "2026-12-31T23:59:00+02:00"])("is answered at %s, also when nothing is cooked", async (now) => {
    expect(await answered(now)).toBe(true);
    expect(await answered(now, (hosts) => (hosts.cooked = () => undefined))).toBe(true);
  });

  test.each<[string, Instead | "hang up"]>([
    ["nothing", "hang up"],
    ["a refusal", { status: 403 }],
    ["too many questions", { status: 429 }],
    ["an error", { status: 500 }],
    ["no such page", { status: 404 }],
    ["a web page", { body: "<html>Huoltokatko</html>" }],
    ["another form", { body: '[{"date":"2027-01-11"}]' }],
  ])("isn't, when the kitchen answers with %s", async (_, instead) => {
    expect(await answered("2027-01-11T08:00:00+02:00", (hosts) => (hosts.instead = () => instead))).toBe(false);
  });
});
