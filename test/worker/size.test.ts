/** The largest answers of a kitchen on Cloudflare, whose storage has a limit for one value. */
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { readPage } from "../../src/data/palmia.ts";
import { addDays, dateOf, type Day, mondayOf, weekday } from "../../src/when.ts";
import { FOODS, palmiaPage } from "../emulator/kitchens.ts";
import { helsinkiPage, html } from "../emulator/recipes.ts";
import { cookbooks, readHelsinki, readNuorten } from "../../src/data/recipes.ts";
import { readBlocks } from "../../src/data/blocks.ts";
import { Recipes } from "../../src/recipes.ts";
import { call } from "../support/computer.ts";
import { server } from "../support/server.ts";

/** Characters of the largest value in the object's storage */
const largest = (folder: string): number =>
  Math.max(
    ...readdirSync(folder, { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".sqlite"))
      .flatMap((f) => {
        const db = new DatabaseSync(join(folder, f));
        const has = db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'kept'").get();
        const n = has ? Number(db.prepare("SELECT max(length(value)) AS n FROM kept").get()!["n"]) : 0;
        db.close();
        return n;
      }),
  );

/** As large as the largest that were seen, and longer: seven dishes in each of three meals, with long ingredients */
const plenty = (day: Day) => (weekday(day) > 4 ? undefined : [0, 1, 2].map((m) => Array.from({ length: 7 }, (_, i) => ({ ...FOODS.fish, labels: [], names: { fi: `Kalapata ${m}${i}`, sv: `Fiskgryta ${m}${i}`, en: `Fish stew ${m}${i}` }, ingredients: "vesi, KALA (lohi), peruna, ".repeat(12) }))));

test("large lists and menus are answered, and kept for the next question", async () => {
  const at = await server();
  at.hosts.cooked = plenty;
  at.hosts.restaurants.espoo.push(...Array.from({ length: 400 }, (_, i) => ({ Id: `many-${i}-${"0".repeat(30)}`, UniqueCode: `Many${i}`, Name: `Moninkertaisen koulu ${i} ${"ä".repeat(80)}`, type: "Koulut", groups: ["A"] })));
  const app = await at.assistant();
  const ask = async () => [await call(app, "menu", { school: "espoo:Many7", when: "next_week" }), await call(app, "menu", { school: "palmia:00000001-0000-4000-8000-000000000000", when: "next_week" })];
  for (const text of await ask()) {
    expect(text).toContain("Kalapata 26");
    expect(text).toContain("For allergies, ask the school's kitchen.");
    expect(text.length).toBeLessThanOrEqual(8_000);
  }
  const asked = at.hosts.heard.length;
  await ask();
  expect(at.hosts.heard).toHaveLength(asked);
  await at.mf.dispose();
  // Half of what Cloudflare allows for one value
  expect(largest(at.folder)).toBeLessThan(1_000_000);
});

test("Palmia's page, twice as large as the largest seen, is read in a moment", () => {
  const monday = mondayOf(dateOf(Date.now()));
  const page = palmiaPage(monday, Array.from({ length: 14 }, (_, i) => addDays(monday, i)).flatMap((day) => (plenty(day) ? [[day, plenty(day)!] as [Day, NonNullable<ReturnType<typeof plenty>>]] : [])));
  expect(page.length).toBeGreaterThan(700_000);
  const start = performance.now();
  expect(readPage(page).languages.en.days).toHaveLength(10);
  expect(performance.now() - start).toBeLessThan(1_000);
  // And no text of somebody else's makes it slow
  const again = performance.now();
  expect(() => readPage(`<div class="${"<".repeat(300_000)}`)).toThrow();
  expect(performance.now() - again).toBeLessThan(1_000);
});

test("a page with recipes, twice as large as the one seen, is read in a moment, and so is one that's meant to be slow", async () => {
  const { h, ul } = html;
  const inner = h(3, "Tarvitset") + ul(...Array.from({ length: 60 }, (_, i) => `${i} dl <span class="${"a".repeat(80)}">vettä</span>`)) + h(3, "Toimi näin") + "<p>Keitä.</p>";
  const page = helsinkiPage([{ title: "Suuri viikko", items: Array.from({ length: 80 }, (_, i) => ({ id: `ruoka-${i}`, title: `Ruoka ${i}`, inner })) }]);
  expect(page.length).toBeGreaterThan(640_000);
  const quick = (run: () => unknown) => {
    const start = performance.now();
    run();
    expect(performance.now() - start).toBeLessThan(1_000);
  };
  quick(() => expect(readHelsinki(page)).toHaveLength(80));
  for (const piece of ["<", "<a", '<a b="', "<a b='<a b=\"", "<!--", "<script>", "<svg>", "<ul>", "</ul>", "<p>"]) quick(() => readBlocks(piece.repeat(400_000 / piece.length)));
  // Saying it doesn't take long either
  const parts = `<main>${"<h2>a</h2><p>Ohje</p><p>b</p>".repeat(60_000)}</main>`;
  const recipe = { id: "x/a", title: "A", ...readNuorten(parts) };
  const [book] = cookbooks(undefined as never);
  const recipes = new Recipes([{ ...book!, id: "x", list: async () => ({ at: 0, value: { entries: [{ id: "x/a", title: "A", url: "" }] } }), recipe: async () => ({ at: 0, value: recipe }) }]);
  const start = performance.now();
  expect(await recipes.recipe({ dish: "A" })).toContain("too long for one answer");
  expect(performance.now() - start).toBeLessThan(1_000);
});
