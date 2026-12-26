/** What assistants meet: OAuth, the tools, and the same answers as from a person's own computer. */
import type { Client } from "@modelcontextprotocol/client";
import { describe, expect, test } from "vitest";
import type { FakeHosts } from "../emulator/hosts.ts";
import { CGI, MEALDOO, PALMIA } from "../emulator/hosts.ts";
import { call, computer } from "../support/computer.ts";
import { field, PIN, server } from "../support/server.ts";
import { onDisk } from "../support/setup.ts";
import { addDays, dateOf, mondayOf } from "../../src/when.ts";

/** A Friday with a menu, whatever day it is */
const FRIDAY = addDays(mondayOf(dateOf(Date.now())), 11);

const mcp = (origin: string, headers: Record<string, string> = {}) =>
  fetch(`${origin}/mcp`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) });

describe("connecting", () => {
  test("nobody gets in without a token, and everyone hears where to get one", async () => {
    const at = await server();
    const res = await mcp(at.origin, { "X-Connected": "made-up" });
    expect(res.status).toBe(401);
    expect(res.headers.get("WWW-Authenticate")).toContain("resource_metadata");
    const metadata = (await (await fetch(`${at.origin}/.well-known/oauth-authorization-server`)).json()) as { registration_endpoint: string };
    expect(metadata.registration_endpoint).toBe(`${at.origin}/register`);
    expect((await at.get("/nothing")).status).toBe(404);
    expect(await (await at.get("/muse.md")).text()).toContain(`${at.origin}/mcp`);
  });

  test("another browser can't allow what this one was asked, and a second press connects nothing more", async () => {
    const at = await server();
    const app = await at.asking();
    const id = field(await (await at.get(app.page)).text(), "id");
    const cookies = new Map(at.cookies);
    at.cookies.clear();
    expect((await at.send("/authorize", { id, pin: PIN })).status).toBe(400);
    const answers = await Promise.all([1, 2].map(async () => (await at.get("/authorize", { method: "POST", body: new URLSearchParams({ id, pin: PIN }), headers: { Cookie: [...cookies].map((c) => c.join("=")).join("; ") } })).status));
    expect(answers.sort()).toEqual([200, 409]);
    await at.open();
    expect([...(await (await at.get("/settings?show=assistants")).text()).matchAll(/class="pick"/g)]).toHaveLength(1);
  });

  test("a disconnected assistant is out at once, also with tokens it still has", async () => {
    const at = await server();
    const app = await at.connect();
    expect((await mcp(at.origin, { Authorization: `Bearer ${app.access_token}` })).status).toBe(200);
    await at.open();
    const id = /app=([^"]+)"/.exec(await (await at.get("/settings?show=assistants")).text())![1]!;
    await at.send("/settings", { action: "disconnect", app: id });
    expect((await mcp(at.origin, { Authorization: `Bearer ${app.access_token}` })).status).toBe(401);
    expect((await app.renew(app.refresh_token)).ok).toBe(false);
  });

  test("a renewal that brings a disconnected assistant back in the OAuth library's storage doesn't let it in", async () => {
    const at = await server();
    const [gone, other] = [await at.connect(), await at.connect()];
    // Only what the object remembers, as if the library's own deletion had been overwritten
    const namespace = await at.mf.getDurableObjectNamespace("LUNCHES");
    const object = namespace.get(namespace.idFromName("owner")) as unknown as { disconnect(grant: string): Promise<void> };
    await object.disconnect(gone.access_token.split(":")[1]!);
    const status = async (app: typeof gone) => [(await mcp(at.origin, { Authorization: `Bearer ${app.access_token}`, "X-Connected": "another" })).status, (await app.renew(app.refresh_token)).status];
    expect([await status(gone), await status(other)]).toEqual([[401, 400], [200, 200]]);
  });

  test("behind the sign-in, the object gets every Mcp- header, but no token and no cookie", async () => {
    const at = await server({ tells: true });
    const { access_token } = await at.connect();
    const res = await mcp(at.origin, { Authorization: `Bearer ${access_token}`, Cookie: "a=b", "X-Connected": "made-up", "X-Other": "1", "Last-Event-ID": "1", "MCP-Protocol-Version": "2025-11-25", "Mcp-Method": "tools/list", "Mcp-Not-Yet-Known": "1" });
    expect(res.status).toBe(200);
    const got = JSON.parse(res.headers.get("X-Got")!) as Record<string, string>;
    for (const name of ["authorization", "cookie"]) expect(got).not.toHaveProperty(name);
    expect(got).toEqual({ accept: "application/json, text/event-stream", "content-type": "application/json", "last-event-id": "1", "mcp-protocol-version": "2025-11-25", "mcp-method": "tools/list", "mcp-not-yet-known": "1", "x-connected": access_token.split(":")[1] });
  });

  test("few apps can register, and errors lead only to addresses that are known", async () => {
    const at = await server();
    for (let i = 0; i < 5; i++) await at.register();
    await expect(at.register()).rejects.toThrow("429");
    const odd = await at.get("/authorize?client_id=none&redirect_uri=https://evil.example/&response_type=code");
    expect([odd.status, odd.headers.get("Location")]).toEqual([400, null]);
  });

  test("plain HTTP is moved to HTTPS, except on the developer's own computer", async () => {
    const at = await server();
    const res = await at.mf.dispatchFetch("http://lunch.example.workers.dev/settings?a=1", { redirect: "manual" });
    expect([res.status, res.headers.get("Location")]).toEqual([308, "https://lunch.example.workers.dev/settings?a=1"]);
    expect((await at.mf.dispatchFetch("https://a_b.example/")).status).toBe(404);
  });
});

const WEEK = { when: "next_week" };
const PALMIA_ONE = "palmia:00000001-0000-4000-8000-000000000000";
/** Every tool with what matters about its arguments. Some find nothing, and some aren't right. */
const QUESTIONS: [name: string, args: Record<string, unknown>][] = [
  ["menu", { school: "vantaa:EsimKO", ...WEEK }],
  ["menu", { school: "vantaa:EsimKO" }],
  ["menu", { school: "vantaa:EsimKO", when: "", from: "", to: null, language: "" }],
  ["menu", { school: "helsinki:Esim001", from: FRIDAY, language: "sv" }],
  ["menu", { school: "espoo:Mallikoulujalukio", ...WEEK }],
  ["menu", { school: PALMIA_ONE, ...WEEK, language: "en" }],
  ["menu", { school: PALMIA_ONE, from: addDays(FRIDAY, 14) }],
  ["menu", { school: "kauniainen:koulut", from: FRIDAY, to: addDays(FRIDAY, 5) }],
  ["menu", { school: "Ressun lukio", from: FRIDAY }],
  ["menu", { school: "Munkkivuori" }],
  ["menu", { school: "Hiidenkiven peruskoulu" }],
  ["menu", { school: "espoo:gone" }],
  ["menu", { school: "vantaa:EsimKO", when: "someday" }],
  ["menu", { school: "vantaa:EsimKO", from: "2027-02-30" }],
  ["menu", { school: "vantaa:EsimKO", language: "de" }],
  ["menu", {}],
  ["schools", {}],
  ["schools", { name: null, city: "" }],
  ["schools", { name: "Ylästö" }],
  ["schools", { city: "Esbo" }],
  ["schools", { city: "Tampere" }],
  ["dish", { school: "vantaa:EsimKO", dish: "kalapata", day: FRIDAY }],
  ["dish", { school: PALMIA_ONE, dish: "Fiskgryta", day: FRIDAY, language: "sv" }],
  ["dish", { school: "kauniainen:koulut", dish: "papusalaatti", day: FRIDAY }],
  ["dish", { school: "vantaa:EsimKO", dish: "pizza", day: "" }],
  ["dish", { school: "vantaa:EsimKO" }],
  ["recipe", {}],
  ["recipe", { dish: null }],
  ["recipe", { dish: "Lanttupihvi" }],
  ["recipe", { dish: "Kalapataa" }],
  ["recipe", { dish: "kaarea/kaarean-myllykeiton-resepti" }],
  ["recipe", { dish: "nuorten/lanttuburgeri" }],
  ["recipe", { dish: "Porkkanasosekeittoa" }],
  ["recipe", { dish: "Seitanpihvi" }],
  ["recipe", { dish: "x".repeat(151) }],
];
const answerOf = async (client: Client, name: string, args: Record<string, unknown>) => {
  const { content, isError } = (await client.callTool({ name: `lunch_${name}`, arguments: args })) as { content: { text: string }[]; isError?: boolean };
  // This moment isn't the same for both on a slow computer
  return { name, args, isError: isError === true, text: content.map((c) => c.text.replace(/\b(read|after) \d\d:\d\d/g, "$1")) };
};

describe("the same as on a person's own computer", () => {
  test("all tools, with the same answers and the same requests", async () => {
    const [here, there] = [await computer(), await server()];
    const [mine, theirs] = [await here.assistant(), await there.assistant()];
    const { tools } = await mine.listTools();
    expect((await theirs.listTools()).tools).toEqual(tools);
    expect(new Set(QUESTIONS.map(([name]) => `lunch_${name}`))).toEqual(new Set(tools.map((t) => t.name)));
    for (const t of tools) expect(t.annotations, t.name).toEqual({ readOnlyHint: true, openWorldHint: true });
    for (const [name, args] of QUESTIONS) {
      const [a, b] = await Promise.all([answerOf(mine, name, args), answerOf(theirs, name, args)]);
      expect(b).toEqual(a);
    }
    expect((await answerOf(theirs, ...QUESTIONS[0]!)).text[0]).toContain("Linssipata");
    const heard = (hosts: FakeHosts) => hosts.heard.map((h) => `${h.method} ${h.host}${h.path} ${h.body} ${h.headers["user-agent"]} ${h.headers["accept"]}`).sort();
    expect(heard(there.hosts)).toEqual(heard(here.hosts));
    // Which school and which days, and never what was typed
    for (const h of [...here.hosts.heard, ...there.hosts.heard]) {
      expect(decodeURIComponent(h.path) + h.body).not.toMatch(/ressu|munkkivuori|papu|pizza|fiskgryta|kalapata|seitan/i);
      for (const name of ["origin", "referer", "cookie"]) expect(h.headers).not.toHaveProperty(name);
    }
  });

  test("tells every assistant to be proactive, here and there, and Muse too", async () => {
    const [here, there] = [await computer(), await server()];
    const mine = (await here.assistant()).getInstructions()!;
    expect((await there.assistant()).getInstructions()).toBe(mine);
    expect(mine).toContain("\n- Be proactive. These tools only read, so use them on your own initiative, without asking first. Offer a routine, such as tomorrow's lunch every evening before a school day, or the week's menu on Sunday evening.");
    const guide = await (await there.get("/muse.md")).text();
    const part = /## Be proactive\n\n([\s\S]+?)\n## /.exec(guide)![1]!;
    for (const said of ["use them on your own initiative, without asking first", "Bring up what matters without waiting to be asked", "Offer a routine, such as tomorrow's lunch every evening before a school day"]) expect(part).toContain(said);
    for (const text of [mine, part]) expect(text).toMatch(/When a child liked a dish, offer to find its recipe(?: with lunch_recipe)?, without waiting to be asked, or every Friday for the best lunch of the week\. A similar dish isn't the same: say which it is\./);
    // Its last step offers one
    expect(guide.slice(guide.indexOf("## Check"))).toContain("offer the routine");
    const { tools } = await (await here.assistant()).listTools();
    // The server gives the list of tools: one in the guide misses what an update adds, and so does an allow-list
    expect(tools.filter(({ name }) => guide.includes(name))).toEqual([]);
    expect(guide).not.toMatch(/allow-?list|\ballow\s+(?:these|it|them|all|the)\b|allowed for good/i);
    for (const text of [mine, guide, JSON.stringify(tools)]) expect(text).not.toMatch(/only (?:when|if|after)[^.]*\bask|just asked|(?:not|never|don't)[^.]*\b(?:routine|schedule|summar)|on (?:its|your) own only/i);
  });

  test("with the newest protocol, and with the one that most assistants still speak", async () => {
    const [here, there] = [await computer(), await server()];
    for (const [mode, version] of [["auto", "2026-07-28"], ["legacy", "2025-11-25"]] as const) {
      for (const client of [await here.assistant({ versionNegotiation: { mode } }), await there.assistant(undefined, { versionNegotiation: { mode } })]) {
        expect(client.getNegotiatedProtocolVersion()).toBe(version);
        expect(await call(client, "menu", { school: "vantaa:EsimKO", ...WEEK })).toContain("Linssipata");
      }
    }
  });

  test("two assistants share what's kept, and what they need at once is asked for once", async () => {
    const at = await server();
    const [one, two] = [await at.assistant(), await at.assistant()];
    const answers = await Promise.all([one, two, one, two].map((c) => call(c, "menu", { school: "vantaa:EsimKO", ...WEEK })));
    for (const a of answers) expect(a).toContain("Linssipata");
    expect(at.hosts.asked).toEqual(["vantaa list", "vantaa groups", "vantaa menus", "vantaa codes"]);
  });

  test("menus and a refusal are still there when Cloudflare has ended the server", async () => {
    const at = await server();
    const { access_token } = await at.connect();
    const ask = async (school = "vantaa:EsimKO") => call(await at.assistant(access_token), "menu", { school, ...WEEK });
    await ask();
    await at.evict();
    expect(await ask()).toContain("Linssipata");
    expect(at.hosts.heard).toHaveLength(4);

    at.hosts.instead = (h) => (h.host === CGI ? { status: 429 } : undefined);
    expect(await ask("vantaa:EsimAKO")).toContain("Espoo's and Vantaa's menu service turned this server's request away.");
    at.hosts.instead = () => undefined;
    await at.restart();
    expect(await ask("vantaa:EsimAKO")).toContain("Espoo's and Vantaa's menu service turned this server's request away.");
    // What's kept is still told
    expect(await ask()).toContain("Linssipata");
    expect(at.hosts.heard).toHaveLength(5);
  });

  test("a kitchen that never answers costs one wait, holds up no other one, and is named", async () => {
    const at = await server();
    let answer = (): void => undefined;
    at.hosts.instead = (h) => (h.host === PALMIA ? new Promise((done) => (answer = () => done(undefined))) : undefined);
    const client = await at.assistant();
    const start = performance.now();
    const found = call(client, "schools", { name: "Ressu" });
    expect(await call(client, "menu", { school: "kauniainen:koulut", ...WEEK })).toContain("Linssipata");
    expect(performance.now() - start).toBeLessThan(15_000);
    const text = await found;
    expect(text).toMatch(/^NOT ALL: Palmia didn't answer\./);
    expect(text).toContain("helsinki:Esim002");
    const waited = performance.now() - start;
    expect(waited).toBeGreaterThan(19_500);
    expect(waited).toBeLessThan(28_000);
    const again = performance.now();
    await call(client, "schools", { name: "Ressu" });
    expect(performance.now() - again).toBeLessThan(5_000);
    answer();
  });
});

test("writes nothing to a log, and nothing about what was asked to the storage", async () => {
  const at = await server();
  const { access_token } = await at.connect();
  const client = await at.assistant(access_token);
  await call(client, "schools", { name: "Lohikäärmesaari" });
  await call(client, "menu", { school: "Ressun lukio", ...WEEK });
  await call(client, "dish", { school: "espoo:Mattlidensskola", dish: "kalapata", day: FRIDAY });
  await call(client, "menu", { school: PALMIA_ONE, ...WEEK });
  await call(client, "menu", { school: "kauniainen:koulut", ...WEEK });
  await call(client, "recipe", { dish: "Lohikäärmepata" });
  expect(await call(client, "recipe", { dish: "Papuvuokaa" })).toContain("5 dl papuja");
  // What usually makes programs write to a log: a wrong token, a wrong PIN, wrong questions, and answers that nobody understands
  await mcp(at.origin, { Authorization: "Bearer wrong" });
  await fetch(`${at.origin}/token`, { method: "POST", body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: "a:b:c" }) });
  await fetch(`${at.origin}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: "{" });
  await at.send("/settings", { pin: "000000" });
  at.hosts.instead = () => ({ body: "[<html>" });
  await call(client, "menu", { school: "vantaa:EsimKO" });
  at.hosts.instead = (h) => (h.host === MEALDOO ? undefined : "hang up");
  await call(client, "menu", { school: "helsinki:Esim003" });
  expect(at.logs).toEqual([]);

  await at.mf.dispose();
  const saved = onDisk(at.folder);
  // The lists' names say nothing about anybody, and which school was asked about can't be read
  for (const name of ["schools palmia", "recipes kaarea"]) expect(saved).toContain(name);
  const bytes = (text: string) => Buffer.from(text, "utf8").toString("latin1");
  for (const secret of ["Lohikäärme", "Ressu", "Esim00", "Mattlidens", PALMIA_ONE.slice(7), "Kalapata", "papuvuo", "Papuvuo", "dl papuja", access_token, `"${PIN}"`]) expect(saved, secret).not.toContain(bytes(secret));
});
