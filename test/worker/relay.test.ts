/** Requests for the menus leave from the Worker's `fetch` handler, which is in Finland, and not from the object. */
import { request } from "node:http";
import { afterEach, describe, expect, test, vi } from "vitest";
import { type Alone, Gate, HOSTS, HOUR } from "../../src/data/gate.ts";
import { NoAnswer } from "../../src/data/send.ts";
import { type Relay, relayed, through } from "../../src/worker/relay.ts";
import { call } from "../support/computer.ts";
import { server } from "../support/server.ts";
import { memory, until } from "../support/setup.ts";

vi.mock("cloudflare:workers", () => ({ waitUntil: () => undefined }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const PAGE = "https://aromi.hel.fi/a";
const LIMITS = { ms: 20_000, bytes: 1000, again: () => true };
const gone = () => Promise.reject(new Error("The handler is gone"));
/** As Cloudflare gives it to the object */
function given(send: Relay) {
  const letGo = vi.fn();
  const given = vi.fn();
  return { letGo, given, relay: Object.assign((...r: Parameters<Relay>) => send(...r), { [Symbol.dispose]: given, dup: () => Object.assign((...r: Parameters<Relay>) => send(...r), { [Symbol.dispose]: letGo }) }) as Relay };
}
/** An answer that breaks off after its first bytes */
const broken = (status = 200) => new Response(new ReadableStream({ start: (c) => (c.enqueue(new TextEncoder().encode("ha")), c.error(new Error("gone"))) }), { status });
const by = (send: Relay, run: () => Promise<{ body: string }>) => through(given(send).relay, async () => new Response((await run()).body)).then((r) => r.text());
const urls = (at: Awaited<ReturnType<typeof server>>) => at.hosts.heard.map((h) => `${h.method} https://${h.host}${h.path}`).sort();

describe("on the built server", () => {
  test.each(["auto", "legacy"] as const)("every request leaves from the handler, also while the answer is streamed (%s)", async (mode) => {
    const at = await server({ lasts: Infinity });
    const client = await at.assistant(undefined, { versionNegotiation: { mode } });
    for (const [name, args] of [["schools", {}], ["menu", { school: "espoo:Mallikoulujalukio", when: "next_week" }], ["dish", { school: "vantaa:EsimKO", dish: "linssipata" }], ["menu", { school: "kauniainen:koulut" }], ["recipe", { dish: "papuvuoka" }]] as const) expect(await call(client, name, args)).not.toMatch(/NOT ALL|didn't answer|went wrong/);
    // The menus are asked for with a body, which has to arrive too
    expect(new Set(at.hosts.heard.map((h) => h.method))).toEqual(new Set(["GET", "POST"]));
    expect(at.hosts.heard.length).toBeGreaterThan(12);
    expect(at.logs.sort()).toEqual(urls(at));
  });

  test("once the handler is gone, the rest is asked from the object, each once", async () => {
    const [at, other] = [await server({ lasts: 5 }), await server()];
    const answers = await Promise.all([at, other].map(async (s) => call(await s.assistant(), "menu", { school: "Mattlidens skola", when: "next_week" })));
    expect(answers[0]).toContain("Linssipata");
    expect(answers[0]!.replace(/read \d\d:\d\d/g, "")).toBe(answers[1]!.replace(/read \d\d:\d\d/g, ""));
    expect(at.logs).toHaveLength(5);
    expect(at.hosts.heard.slice(5).some((h) => h.method === "POST")).toBe(true);
    expect(urls(at)).toEqual(urls(other));
  });

  test.each([
    ["schools", { name: "Ylästö" }, /VantaaAromieMenus.*GetPageInfo/, "vantaa:EsimKO"],
    ["menu", { school: "vantaa:EsimKO" }, /RestaurantMeals/, "Linssipata"],
    ["recipe", { dish: "Papuvuoka" }, /kouluruokareseptit/, "5 dl papuja"],
    ["recipe", { dish: "Papuvuoka" }, /papuvuoan/, "5 dl papuja"],
  ] as const)("an assistant that hangs up during lunch_%s %j doesn't make %s asked for twice", async (name, args, slow, found) => {
    const at = await server({ lasts: Infinity });
    const { access_token } = await at.connect();
    let go = (): void => undefined;
    const held = new Promise<undefined>((resolve) => (go = () => resolve(undefined)));
    at.hosts.instead = (h) => (slow.test(h.path) ? held : undefined);
    // The token is for the server's usual address
    const headers = { Host: new URL(at.origin).host, Authorization: `Bearer ${access_token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
    const left = request(new URL("/mcp", await at.direct()).href, { method: "POST", headers }).on("error", () => undefined);
    left.end(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: `lunch_${name}`, arguments: args } }));
    await until("the service to be asked", () => at.hosts.heard.some((h) => slow.test(h.path)));
    left.socket!.resetAndDestroy();
    // Long enough for the server to notice
    await new Promise((r) => setTimeout(r, 300));
    const second = call(await at.assistant(access_token), name, args);
    go();
    expect(await second).toContain(found);
    expect(new Set(urls(at)).size).toBe(at.hosts.heard.length);
  });

  test("the version before can still ask while an update is under way", async () => {
    const at = await server();
    const objects = await at.mf.getDurableObjectNamespace("LUNCHES");
    const object = objects.get(objects.idFromName("owner"));
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "lunch_schools", arguments: { name: "Ylästö" } } });
    const answer = await object.fetch(`${at.origin}/mcp`, { method: "POST", body, headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" } });
    expect(await answer.text()).toContain("vantaa:EsimKO");
    expect(at.hosts.heard.length).toBeGreaterThan(0);
  });
});

describe("the relay", () => {
  test("whoever waits for what another one asked gets it, though that one's handler is gone", async () => {
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => Response.json(`${init.method} ${String(init.body)} from the object`));
    let last: Promise<unknown> = Promise.resolve();
    const alone: Alone = (_, run) => {
      const next = last.then(run);
      last = next.catch(() => undefined);
      return next;
    };
    const { kept } = memory();
    const gate = new Gate(kept, relayed, alone);
    const kitchen = { ...HOSTS.helsinki, host: HOSTS.helsinki };
    const question = () => gate.keep(kitchen, "page", async () => ({ body: await gate.ask(kitchen, PAGE, String, { body: [null] }) }), () => HOUR);
    let leave = () => {};
    const left = new Promise<void>((resolve) => (leave = resolve));
    const second = vi.fn(async () => Response.json("from the second"));
    const answers = Promise.all([by(async () => left.then(gone), question), by(second, question)]);
    leave();
    expect(await answers).toEqual(Array(2).fill("POST [null] from the object"));
    expect(second).not.toHaveBeenCalled();
  });

  test("an answer that breaks off with its handler is asked for again, once", async () => {
    const direct = vi.fn(async () => new Response("whole"));
    vi.stubGlobal("fetch", direct);
    let there = true;
    const relay: Relay = async (url) => {
      if (url) return broken();
      return there ? undefined : gone();
    };
    // The service's own fault: that's no answer
    await expect(by(relay, () => relayed(PAGE, LIMITS))).rejects.toBeInstanceOf(NoAnswer);
    expect(direct).not.toHaveBeenCalled();
    there = false;
    expect(await by(relay, () => relayed(PAGE, LIMITS))).toBe("whole");
    expect(direct).toHaveBeenCalledOnce();
  });

  test.each([403, 429])("a %i whose page was lost with the handler is still a no, and nothing is asked again", async (status) => {
    const direct = vi.fn(async () => Response.json([]));
    vi.stubGlobal("fetch", direct);
    const gate = new Gate(memory().kept, relayed, (_, run) => run());
    const kitchen = { ...HOSTS.kaarea, host: HOSTS.kaarea };
    const handler = vi.fn(async (url?: string) => (url ? broken(status) : gone()));
    for (let i = 0; i < 2; i++) await expect(by(handler, () => gate.askPage(kitchen, PAGE, (body) => ({ body })))).rejects.toThrow("Kaarea turned this server's request away.");
    expect(handler).toHaveBeenCalledOnce();
    expect(direct).not.toHaveBeenCalled();
  });

  test("what's asked for again counts, and the limit holds for it too", async () => {
    const direct = vi.fn(async () => Response.json("from the object"));
    vi.stubGlobal("fetch", direct);
    const { kept } = memory();
    const gate = new Gate(kept, relayed, (_, run) => run());
    const kitchen = { ...HOSTS.kaarea, host: HOSTS.kaarea };
    const ask = () => by(gone, () => gate.ask(kitchen, PAGE, (body) => ({ body: String(body) })));
    expect(await ask()).toBe("from the object");
    const limit = { what: "asked kaarea", most: HOSTS.kaarea.most, ms: HOUR };
    let left = 0;
    while (left < HOSTS.kaarea.most - 3 && kept.allow(limit).ok) left++;
    expect(left).toBe(HOSTS.kaarea.most - 3);
    // Only one more is allowed, and that one is lost
    await expect(ask()).rejects.toThrow("Kaarea didn't answer.");
    expect(direct).toHaveBeenCalledOnce();
  });

  test("a question with a body is asked with it, by the handler and by the object", async () => {
    const direct = vi.fn(async (_: string, init: RequestInit) => new Response(`${init.method} ${String(init.body)}`));
    vi.stubGlobal("fetch", direct);
    const handler = vi.fn(async (url?: string, _ms?: number, body?: string) => (url ? new Response(`handler ${body}`) : undefined));
    expect(await by(handler, () => relayed(PAGE, LIMITS, "[1]"))).toBe("handler [1]");
    expect(await by(gone, () => relayed(PAGE, LIMITS, "[1]"))).toBe("POST [1]");
    expect(new Headers(direct.mock.calls[0]![1].headers).get("Content-Type")).toBe("application/json");
  });

  test("a web page is asked for as one, by the handler and by the object, and anything else as JSON", async () => {
    const direct = vi.fn(async (_: string, init: RequestInit) => new Response(new Headers(init.headers).get("Accept")));
    vi.stubGlobal("fetch", direct);
    const handler = vi.fn(async (url?: string, _ms?: number, _body?: string, accept?: string) => (url ? new Response(`handler ${accept}`) : undefined));
    expect(await by(handler, () => relayed(PAGE, LIMITS, undefined, "text/html"))).toBe("handler text/html");
    expect(await by(gone, () => relayed(PAGE, LIMITS, undefined, "text/html"))).toBe("text/html");
    expect(await by(gone, () => relayed(PAGE, LIMITS))).toBe("application/json");
    // Without a handler at all, as for the version before an update
    expect((await relayed(PAGE, LIMITS, undefined, "text/html")).body).toBe("text/html");
  });

  test("no answer, and one that's too long, are that, and no reason to ask again", async () => {
    const direct = vi.fn();
    vi.stubGlobal("fetch", direct);
    for (const answer of [undefined, new Response("x".repeat(LIMITS.bytes + 1))]) await expect(by(async (url) => (url ? answer : undefined), () => relayed(PAGE, LIMITS))).rejects.toBeInstanceOf(NoAnswer);
    expect(direct).not.toHaveBeenCalled();
  });

  test("a handler that's lost without a word keeps nobody waiting, and isn't asked again", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", async () => new Response("from the object"));
    const lost = vi.fn(() => new Promise<never>(() => undefined));
    const said = by(lost, async () => {
      await relayed(PAGE, LIMITS);
      return relayed(PAGE, LIMITS);
    });
    await vi.advanceTimersByTimeAsync(LIMITS.ms + 5000);
    expect(await said).toBe("from the object");
    // The page, and whether it's still there
    expect(lost).toHaveBeenCalledTimes(2);
  });

  test("is kept until a streamed answer has ended, and then given back", async () => {
    const { relay, letGo, given: first } = given(async () => new Response("late"));
    let go = () => {};
    const held = new Promise<void>((resolve) => (go = resolve));
    const answer = await through(relay, async () => {
      const { readable, writable } = new TransformStream();
      void (async () => {
        await held;
        const { body } = await relayed(PAGE, LIMITS);
        const writer = writable.getWriter();
        await writer.write(new TextEncoder().encode(body));
        await writer.close();
      })();
      return new Response(readable, { status: 201, headers: { "X-A": "b" } });
    });
    expect([answer.status, answer.headers.get("X-A")]).toEqual([201, "b"]);
    expect(first).toHaveBeenCalledOnce();
    expect(letGo).not.toHaveBeenCalled();
    go();
    expect(await answer.text()).toBe("late");
    expect(letGo).toHaveBeenCalledOnce();

    // An assistant that hangs up, at once and once something is there for it
    for (const ms of [0, 5]) {
      const left = given(async () => undefined);
      const endless = await through(left.relay, async () => new Response(new ReadableStream({ start: (c) => c.enqueue(new Uint8Array(3)) })));
      if (ms) await new Promise((r) => setTimeout(r, ms));
      await endless.body!.cancel();
      expect(left.letGo).toHaveBeenCalledOnce();
    }

    // … but not before what's on its way is there
    vi.stubGlobal("fetch", async () => new Response("from the object"));
    let arrive = () => {};
    const busy = given(() => new Promise((resolve) => (arrive = () => resolve(new Response("from the handler")))));
    let work: Promise<string[]> | undefined;
    const answered = await through(busy.relay, async () => {
      work = (async () => [(await relayed(PAGE, LIMITS)).body, (await relayed(PAGE, LIMITS)).body])();
      return new Response(new ReadableStream({ start: (c) => c.enqueue(new Uint8Array(3)) }));
    });
    await answered.body!.cancel();
    expect(busy.letGo).not.toHaveBeenCalled();
    arrive();
    // The next one has no handler any more
    expect(await work).toEqual(["from the handler", "from the object"]);
    expect(busy.letGo).toHaveBeenCalledOnce();

    const other = given(async () => undefined);
    await through(other.relay, async () => new Response(null, { status: 202 }));
    await expect(through(other.relay, () => Promise.reject(new Error("no")))).rejects.toThrow("no");
    expect(other.letGo).toHaveBeenCalledTimes(2);
  });
});
