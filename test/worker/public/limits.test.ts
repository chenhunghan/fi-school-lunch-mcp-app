/** How much one address and everybody together may ask, and what's remembered of them. Names no source, tool or town, so it's the same in every project with a public server. */
import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Client } from "@modelcontextprotocol/client";
import { describe, expect, test } from "vitest";
import about from "../../../public.json" with { type: "json" };
import { callerOf } from "../../../src/public/caller.ts";
import { LastHour, MOST_AT_ONCE, MOST_KB, REPOSITORY, requestsIn } from "../../../src/public/limits.ts";
import { MOST } from "../../../src/public/own.ts";
import { HEADERS, publicServer } from "../../support/public.ts";
import { onDisk, until } from "../../support/setup.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const [ONE, OTHER] = ["192.0.2.1", "198.51.100.7"];

/** The question that shows whether the server works */
const { tool, arguments: args, expect: expected } = about.check;
async function works(client: Client): Promise<void> {
  const { content } = (await client.callTool({ name: tool, arguments: args })) as { content: { text: string }[] };
  for (const said of expected) expect(content[0]!.text).toContain(said);
}
const ping = { jsonrpc: "2.0", id: 7, method: "ping" };

/** What the server's rows are called */
const names = (folder: string): string[] =>
  readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".sqlite"))
    .flatMap((f) => {
      const db = new DatabaseSync(join(folder, f));
      const has = db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'kept'").get();
      const all = has ? db.prepare("SELECT name FROM kept").all().map((row) => String(row["name"])) : [];
      db.close();
      return all;
    });

describe("who's counted", () => {
  test.each([
    ["192.0.2.1", "192.0.2.1"],
    ["2001:db8:1:2::1", "2001:db8:1:2"],
    ["2001:DB8:1:2:ffff:0:0:9", "2001:db8:1:2"],
    ["::ffff:192.0.2.1", "192.0.2.1"],
  ])("%s as %s", (address, caller) => {
    expect(callerOf(new Request("https://some.example.com/", { headers: { "CF-Connecting-IP": address, "X-Forwarded-For": "203.0.113.9" } }))).toBe(caller);
  });
});

describe("the last hour", () => {
  test("one address gets its number, whatever it sends at once, and the others get theirs", () => {
    const hour = new LastHour();
    for (let i = 0; i < MOST.fromOne - 1; i++) expect(hour.count("a", 1, 0)).toBeUndefined();
    // Two don't fit, one does
    expect(hour.count("a", 2, 0)).toMatchObject({ waitMs: HOUR });
    expect(hour.count("a", 1, 10 * MINUTE)).toBeUndefined();
    expect(hour.count("a", 1, 10 * MINUTE)).toMatchObject({ waitMs: 50 * MINUTE });
    expect(hour.count("b", 1, 10 * MINUTE)).toBeUndefined();
  });

  test("each request counts for an hour, so nobody gets twice as many around a full hour", () => {
    const hour = new LastHour();
    for (const at of [0, 30 * MINUTE]) for (let i = 0; i < MOST.fromOne / 2; i++) hour.count("a", 1, at);
    expect(hour.count("a", 1, HOUR - 1)).toMatchObject({ waitMs: 1 });
    for (let i = 0; i < MOST.fromOne / 2; i++) expect(hour.count("a", 1, HOUR)).toBeUndefined();
    expect(hour.count("a", 1, HOUR)).toMatchObject({ waitMs: 30 * MINUTE });
  });

  test("whoever is refused isn't counted, so waiting helps, and the longest wait is told", () => {
    const hour = new LastHour();
    let from = 0;
    for (; from * MOST.fromOne < MOST.fromAll; from++) for (let i = 0; i < Math.min(MOST.fromOne, MOST.fromAll - from * MOST.fromOne); i++) expect(hour.count(`${from}`, 1, from * MINUTE)).toBeUndefined();
    const now = from * MINUTE;
    expect(hour.count("new", 1, now)).toMatchObject({ waitMs: HOUR - now });
    // The server has room again before this address has
    expect(hour.count("1", 1, now)).toMatchObject({ waitMs: HOUR + MINUTE - now });
    for (let i = 0; i < 100; i++) hour.count("new", 1, now);
    expect(hour.count("new", 1, HOUR)).toBeUndefined();
  });

  test("a request with several questions counts as many, and an empty one as one", () => {
    expect([ping, [ping], [ping, ping, ping], [], null, undefined, "x"].map(requestsIn)).toEqual([1, 1, 3, 1, 1, 1, 1]);
  });

  test("public.json tells the numbers that hold, and a day of them fits into Cloudflare's free one", () => {
    for (const [language, text] of Object.entries(about.limits)) for (const most of Object.values(MOST)) expect(text).toContain(most.toLocaleString(language));
    // With room for the pages, for refusals and for another server in the account
    expect(MOST.fromAll * 24).toBeLessThanOrEqual(75_000);
    expect(MOST.fromOne * 2).toBeLessThan(MOST.fromAll);
  });
});

describe("on the built server", () => {
  test.each([
    ["auto", "2026-07-28"],
    ["legacy", "2025-11-25"],
  ] as const)("an assistant connects with no sign-in at all, and gets an answer (%s)", async (mode, version) => {
    const at = await publicServer({ tells: true });
    const client = await at.assistant(ONE, { versionNegotiation: { mode } });
    expect(client.getNegotiatedProtocolVersion()).toBe(version);
    expect((await client.listTools()).tools.map((t) => t.name)).toContain(tool);
    await works(client);
    // Every request to a source left from the handler, which is in Finland
    const { relayed } = await at.told();
    expect(relayed.length).toBeGreaterThan(0);
    expect(relayed.sort()).toEqual(at.hosts.heard.map((h) => `https://${h.host}${h.path}`).sort());
  });

  test("a flood from one address leaves the others served, and tells whoever sends it when it can go on", async () => {
    const at = await publicServer();
    const [auto, legacy, other] = [await at.assistant(ONE), await at.assistant(ONE, { versionNegotiation: { mode: "legacy" } }), await at.assistant(OTHER)];
    await works(auto);
    // More than anybody gets. What isn't answered doesn't count
    while ((await at.pings(MOST_AT_ONCE, ONE)) === 200);
    while ((await at.pings(1, ONE)) === 200);
    const asked = at.hosts.heard.length;

    const res = await at.send(ping, ONE);
    expect([res.status, res.headers.get("Content-Type"), res.headers.get("Cache-Control")]).toEqual([429, "application/json", "no-store"]);
    const wait = Number(res.headers.get("Retry-After"));
    expect(wait).toBeGreaterThan(3_000);
    expect(wait).toBeLessThanOrEqual(3_600);
    const { error, ...rest } = (await res.json()) as { error: { code: number; message: string } };
    expect(rest).toEqual({ jsonrpc: "2.0", id: ping.id });
    expect(error.code).toBe(-32000);
    expect(error.message).toMatch(new RegExp(`at most ${MOST.fromOne.toLocaleString("en")} requests an hour from one internet address.* Try again in \\d\\d minutes\\. .*${REPOSITORY}$`));
    // Several at once have no id of their own
    expect(await (await at.send([ping, ping], ONE)).json()).toMatchObject({ id: null, error });

    // What a real client gives to whoever asked
    for (const client of [auto, legacy]) await expect(client.callTool({ name: tool, arguments: args })).rejects.toThrow(/Try again in \d\d minutes/);
    for (const mode of ["auto", "legacy"] as const) await expect(at.assistant(ONE, { versionNegotiation: { mode } })).rejects.toThrow(/Try again in \d\d minutes/);
    await works(other);
    await works(await at.assistant("203.0.113.9"));
    expect(at.hosts.heard).toHaveLength(asked);
  });

  test("many addresses of one IPv6 connection are one", async () => {
    const at = await publicServer();
    for (let i = 0; i < 10; i++) expect(await at.pings(MOST.fromOne / 10, `2001:db8:1:2::${i}`)).toBe(200);
    expect((await at.send(ping, "2001:db8:1:2:9:9:9:9")).status).toBe(429);
    expect((await at.send(ping, "2001:db8:1:3::1")).status).toBe(200);
  });

  test("all together get no more than the day has room for", async () => {
    const at = await publicServer();
    for (let left = MOST.fromAll, i = 1; left > 0; left -= MOST.fromOne, i++) expect(await at.pings(Math.min(left, MOST.fromOne), `192.0.2.${i}`)).toBe(200);
    const res = await at.send(ping, OTHER);
    expect([res.status, Number(res.headers.get("Retry-After")) > 3_000]).toEqual([429, true]);
    expect(await res.text()).toContain(`This public server answers at most ${MOST.fromAll.toLocaleString("en")} requests an hour, and it has. Try again in `);
    // Whoever comes to see what it is still can
    for (const path of ["/", "/mcp/server-card"]) expect((await at.get(path)).status).toBe(200);
  });

  test("several questions in one request are answered, but not so many that they'd use up what one may ask", async () => {
    const at = await publicServer({ tells: true });
    const answers = async (n: number) => {
      const res = await at.send(Array.from({ length: n }, (_, id) => ({ ...ping, id })), ONE);
      return [res.status, await res.text()] as const;
    };
    const [status, text] = await answers(MOST_AT_ONCE);
    expect([status, text.match(/"result":\{\}/g)?.length]).toEqual([200, MOST_AT_ONCE]);
    for (const n of [MOST_AT_ONCE + 1, 100, 1_000]) expect(await answers(n)).toEqual([400, JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: `This server answers at most ${MOST_AT_ONCE} questions in one request.` }, id: null })]);
  });

  test("a request that's too large is refused, also when it doesn't say how large it is", async () => {
    const at = await publicServer({ tells: true });
    const fits = JSON.stringify({ ...ping, params: { _meta: { x: "x".repeat(MOST_KB * 1024 - 100) } } });
    expect((await at.send(fits)).status).toBe(200);
    expect((await at.told()).headers).toHaveLength(1);
    const res = await at.send(`${fits}${" ".repeat(200)}`);
    expect([res.status, await res.json()]).toEqual([413, { jsonrpc: "2.0", id: null, error: { code: -32000, message: `This server takes at most ${MOST_KB} KB in one request.` } }]);
    // It goes on for ever, and is refused before it ends
    const status = await new Promise<number | undefined>((done, failed) => {
      const endless = request(`${at.origin}/mcp`, { method: "POST", headers: HEADERS }, (answer) => {
        clearInterval(more);
        done(answer.statusCode);
        endless.destroy();
      }).on("error", failed);
      const more = setInterval(() => endless.write(" ".repeat(10_000)), 1);
    });
    expect(status).toBe(413);
    expect((await at.told()).headers).toEqual([]);
  });

  test("nothing that an assistant sends by mistake is passed on, but every Mcp- header is", async () => {
    const at = await publicServer({ tells: true });
    const protocol = { "mcp-protocol-version": "2025-11-25", "mcp-method": "ping", "mcp-not-yet-known": "1", "last-event-id": "1" };
    const res = await at.send(ping, ONE, { ...protocol, Authorization: "Bearer secret", Cookie: "a=b", "X-Connected": "1", "X-Forwarded-For": OTHER });
    expect(res.status).toBe(200);
    expect((await at.told()).headers).toEqual([{ accept: HEADERS.Accept, "content-type": HEADERS["Content-Type"], ...protocol }]);
  });

  test("what isn't a question gets the protocol's own error, and nobody can wait for news, which would keep the server awake", async () => {
    const at = await publicServer();
    for (const wrong of ["{", "", "null", "[]", '"x"', "{}"]) {
      const res = await at.send(wrong);
      expect([wrong, res.status, ((await res.json()) as { error: object }).error]).toEqual([wrong, 400, expect.objectContaining({ code: expect.any(Number) })]);
    }
    const client = await at.assistant(ONE);
    expect(client.getServerCapabilities()?.tools?.listChanged).toBe(false);
    const version = "2026-07-28";
    const listen = await at.send(
      { jsonrpc: "2.0", id: 1, method: "subscriptions/listen", params: { notifications: { toolsListChanged: true }, _meta: { "io.modelcontextprotocol/protocolVersion": version, "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" }, "io.modelcontextprotocol/clientCapabilities": {} } } },
      ONE,
      { "MCP-Protocol-Version": version, "Mcp-Method": "subscriptions/listen" },
    );
    // Its answer ends
    expect(await listen.text()).toMatch(/"error":\{"code":-32\d+,"message":"[^"]*[Ss]ubscription/);
    expect(at.logs).toEqual([]);
  });
});

test("a request writes nothing to the storage, however many there are", async () => {
  const at = await publicServer({ tells: true });
  await works(await at.assistant(ONE));
  expect((await at.told()).written).toBeGreaterThan(0);
  for (const from of [ONE, OTHER]) {
    await works(await at.assistant(from));
    expect(await at.pings(MOST.fromOne, from)).toBe(429);
  }
  const { read, written } = await at.told();
  expect(written).toBe(0);
  expect(read).toBeLessThan(50);
});

test("nothing about who asks is written or logged, also when Cloudflare ends the server and it starts again", async () => {
  const at = await publicServer();
  const addresses = [ONE, OTHER, "2001:db8:1:2::1"];
  for (let i = 0; i < 2; i++) {
    for (const from of addresses) {
      await works(await at.assistant(from));
      expect(await at.pings(MOST.fromOne, from)).toBe(429);
    }
    await at.evict();
  }
  for (const wrong of ["{", "x".repeat(MOST_KB * 1024 + 1)]) await (await at.send(wrong)).text();
  expect(at.logs).toEqual([]);
  await at.mf.dispose();
  const saved = onDisk(at.folder);
  // Somebody asked a source, and only a number between 0 and 63 says who
  const groups = names(at.folder).filter((name) => / by /.test(name));
  expect(groups.length).toBeGreaterThan(0);
  for (const name of groups) expect(name).toMatch(/^times asked \w+ by [1-6]?\d$/);
  for (const from of [...addresses, "2001:db8:1:2"]) {
    const hash = createHash("sha256").update(from).digest();
    for (const trace of [from, hash.toString("hex"), hash.toString("base64"), hash.toString("base64url").slice(0, 22), hash.toString("latin1")]) expect(saved, from).not.toContain(trace);
  }
});

test("what's kept is found quickly, however much there is", async () => {
  const at = await publicServer({ tells: true });
  await at.fill(5_000);
  await at.told();
  await works(await at.assistant(ONE));
  const { read, relayed } = await at.told();
  expect(relayed.length).toBeGreaterThan(0);
  expect(read).toBeLessThan(500);
});

test("an assistant that hangs up holds up nobody, and what it asked for isn't asked for twice", async () => {
  const at = await publicServer();
  let go = (): void => undefined;
  const held = new Promise<undefined>((resolve) => (go = () => resolve(undefined)));
  at.hosts.instead = () => held;
  const body = JSON.stringify({ ...ping, method: "tools/call", params: { name: tool, arguments: args } });
  const left = request(new URL("/mcp", await at.direct()).href, { method: "POST", headers: { ...HEADERS, "CF-Connecting-IP": ONE } }).on("error", () => undefined);
  left.end(body);
  await until("the source to be asked", () => at.hosts.heard.length === 1);
  left.socket!.resetAndDestroy();
  // Long enough for the server to notice
  await new Promise((r) => setTimeout(r, 300));
  const other = works(await at.assistant(OTHER));
  go();
  await other;
  expect(new Set(at.hosts.heard.map((h) => h.host + h.path)).size).toBe(at.hosts.heard.length);
});
