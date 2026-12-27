import { existsSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";
import { HOST_IDS, PATIENCE } from "../src/data/gate.ts";
import { aloneIn, clear, FILE, locked, lockOf, openKept } from "../src/local/files.ts";
import { call, computer } from "./support/computer.ts";
import { later, onDisk, program, temporaryFolder, until } from "./support/setup.ts";

const ended = (child: { once(event: "exit", fn: (code: number | null) => void): unknown }) => new Promise<number | null>((done) => child.once("exit", done));
const ESPOO = { school: "espoo:Keksittykoulu", when: "next_week" };
const KAUNIAINEN = { school: "kauniainen:koulut", when: "next_week" };
const FOUR = ["espoo codes", "espoo groups", "espoo list", "espoo menus"];

describe("the command", () => {
  test("answers an assistant, and what it read is there the next time, in a folder that only this person can read", async () => {
    const pc = await computer();
    const first = await pc.assistant();
    expect(await call(first, "menu", ESPOO)).toContain("Linssipata");
    await first.close();
    await call(await pc.assistant(), "menu", ESPOO);
    expect(pc.hosts.asked.sort()).toEqual(FOUR);
    if (process.platform !== "win32") {
      expect(statSync(pc.folder).mode & 0o777).toBe(0o700);
      for (const file of readdirSync(pc.folder)) expect(statSync(join(pc.folder, file)).mode & 0o077, file).toBe(0);
    }
  });

  test("two assistants at once: each kitchen is asked once", async () => {
    const pc = await computer();
    const [one, two] = await Promise.all([pc.assistant(), pc.assistant()]);
    const all = await Promise.all([call(one, "menu", ESPOO), call(two, "menu", ESPOO), call(one, "menu", KAUNIAINEN), call(two, "menu", KAUNIAINEN)]);
    for (const text of all) expect(text).toMatch(/Linssipata[\s\S]*read \d\d:\d\d/);
    expect(pc.hosts.asked.sort()).toEqual([...FOUR, "kauniainen"]);
  });

  test("ends with its assistant, also while a service hasn't answered", async () => {
    const pc = await computer();
    let answer = (): void => undefined;
    pc.hosts.instead = () => new Promise((done) => (answer = () => done(undefined)));
    const child = pc.start();
    const end = ended(child);
    const say = (message: object) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
    say({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } });
    say({ method: "notifications/initialized" });
    say({ id: 2, method: "tools/call", params: { name: "lunch_menu", arguments: KAUNIAINEN } });
    await until("the service to be asked", () => pc.hosts.heard.length === 1);
    child.stdin.end();
    expect(await end).toBe(0);
    answer();
  });

  test("the words that were typed leave nothing on the disk", async () => {
    const pc = await computer();
    const client = await pc.assistant();
    await call(client, "schools", { name: "lohikäärmesaari" });
    await call(client, "dish", { school: "espoo:Keksittykoulu", dish: "drakgryta" });
    await call(client, "recipe", { dish: "Lohikäärmepata" });
    const saved = onDisk(pc.folder);
    for (const name of ["schools helsinki", "recipes kaarea"]) expect(saved).toContain(name);
    for (const asked of ["lohik", "drakgryta"]) expect(saved).not.toContain(asked);
  });

  test("reset deletes everything, also a damaged file", async () => {
    const pc = await computer();
    await call(await pc.assistant(), "menu", ESPOO);
    expect(onDisk(pc.folder)).toContain("menu espoo:Keksittykoulu");
    expect(await pc.run(["reset"])).toMatchObject({ code: 0, stdout: expect.stringContaining("Everything it kept is deleted") });
    expect(onDisk(pc.folder)).not.toContain("menu espoo:Keksittykoulu");
    const { database, close } = openKept(join(pc.folder, FILE));
    expect(database.all("SELECT * FROM kept")).toEqual([]);
    close();
    writeFileSync(join(pc.folder, FILE), "x".repeat(8192));
    expect(await pc.run([])).toMatchObject({ code: 1, stderr: expect.stringContaining("is damaged. Delete it with the command reset") });
    expect(await pc.run(["reset"])).toMatchObject({ code: 0 });
    expect(existsSync(join(pc.folder, FILE))).toBe(false);
  });

  test("after a reset, an assistant that's open goes on: it asks again", async () => {
    const pc = await computer();
    const open = await pc.assistant();
    await call(open, "menu", KAUNIAINEN);
    expect(await pc.run(["reset"])).toMatchObject({ code: 0 });
    expect(await call(open, "menu", KAUNIAINEN)).toContain("Linssipata");
    // And it shares what it has with the next one
    await call(await pc.assistant(), "menu", KAUNIAINEN);
    expect(pc.hosts.asked).toEqual(["kauniainen", "kauniainen"]);
  });

  test("reset waits for whichever host is being asked, so nothing is written down after it", async () => {
    // One that's missing in the list wouldn't be waited for
    const at = await program("2026-12-25T10:21:00+02:00");
    await Promise.all([at.answers.schools({}), at.answers.menu(KAUNIAINEN as Parameters<typeof at.answers.menu>[0]), at.recipes.recipe({}), at.recipes.recipe({ dish: "espoo/porkkanasosekeitto" })]);
    expect(new Set(HOST_IDS)).toEqual(new Set(at.database.all("SELECT name FROM kept WHERE name LIKE 'times asked %'").map((r) => String(r["name"]).slice(12))));
    for (const service of [HOST_IDS[0]!, HOST_IDS.at(-1)!]) {
      const folder = temporaryFolder();
      const { kept, close } = openKept(join(folder, FILE));
      later(close);
      let answer = (): void => undefined;
      const asking = locked(join(folder, lockOf(service)), () => new Promise<void>((done) => (answer = () => done(kept.put("menus", 1)))));
      const reset = clear(folder, HOST_IDS);
      answer();
      expect(kept.get("menus")).toBe(1);
      await Promise.all([asking, reset]);
      expect(kept.get("menus")).toBeUndefined();
    }
  });

  test("an assistant doesn't wait for another one's question for longer than for its own", async () => {
    const alone = aloneIn(temporaryFolder());
    let answer = (): void => undefined;
    const asking = alone("cgi", () => new Promise<void>((done) => (answer = done)));
    const start = Date.now();
    vi.useFakeTimers({ toFake: ["Date"], now: start });
    later(() => vi.useRealTimers());
    let said = "";
    const second = alone("cgi", async () => "asked").catch((err: Error) => err.message).then((text) => (said = text));
    vi.setSystemTime(start + PATIENCE - 1_000);
    await new Promise((r) => setTimeout(r, 300));
    expect(said).toBe("");
    vi.setSystemTime(start + PATIENCE + 1);
    expect(await second).toMatch(/^Another assistant on this computer is still asking/);
    answer();
    await asking;
    expect(await alone("cgi", async () => "asked")).toBe("asked");
  });

  test("an unknown word explains what there is, and touches nothing", async () => {
    const pc = await computer();
    expect(await pc.run(["setup"])).toMatchObject({ code: 1, stdout: expect.stringContaining("reset     delete the menus and recipes that were kept") });
    expect(await pc.run(["--help"])).toMatchObject({ code: 0 });
    expect(existsSync(pc.folder)).toBe(false);
  });
});
