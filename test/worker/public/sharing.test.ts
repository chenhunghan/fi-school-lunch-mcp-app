/** What one caller leaves of a source for the others. Names no source, tool or town, so it's the same in every project with a public server. */
import { describe, expect, test } from "vitest";
import { type Alone, Gate, HOUR } from "../../../src/data/gate.ts";
import type { Send } from "../../../src/data/send.ts";
import { SOURCES } from "../../../src/public/own.ts";
import { askingFor, groupOf, SharedKept, turns } from "../../../src/public/sharing.ts";
import { memory } from "../../support/setup.ts";

const ONE = "192.0.2.1";
/** Others, each in another of the 64 groups */
const OTHERS = Array.from({ length: 250 }, (_, i) => `198.51.100.${i}`).filter((a, i, all) => groupOf(a) !== groupOf(ONE) && all.findIndex((b) => groupOf(b) === groupOf(a)) === i);
const MINUTE = 60_000;

/** A gate over the same storage, whose clock the test moves. A new one is what's there after Cloudflare has ended the object */
function sharing() {
  const clock = { at: Date.parse("2027-01-11T08:00:00+02:00") };
  const { database } = memory();
  let sent = 0;
  const send: Send = async () => ({ status: 200, body: `${++sent}`, headers: new Headers() }) as never;
  const open = (alone: Alone = turns()) => new Gate(new SharedKept(database, undefined, () => clock.at), send, alone);
  const at = {
    clock,
    gate: open(),
    again: () => (at.gate = open()),
    get sent() {
      return sent;
    },
    /** One request to a source for this caller */
    ask: (source: { id: string; name: string }, caller: string): Promise<unknown> => askingFor(caller, () => at.gate.ask({ ...source, host: source as never }, `https://source.example/${Math.random()}`, String)),
    /** How many this caller gets, and what it's told then */
    async all(source: { id: string; name: string }, caller: string): Promise<[number, string]> {
      for (let n = 0; ; n++) {
        const no = await at.ask(source, caller).then(() => undefined, (err: Error) => err.message);
        if (no !== undefined) return [n, no];
      }
    },
  };
  return at;
}

describe.each(SOURCES as { id: string; name: string; most: number }[])("$name, asked at most $most times an hour", (source) => {
  const half = Math.ceil(source.most / 2);

  test("gives one caller half, also after the server has ended and started again, and the rest to the others", async () => {
    const at = sharing();
    expect(await at.all(source, ONE)).toEqual([half, `${source.name} is asked at most ${source.most} times an hour, and your assistant's internet address has used its half. The rest is for others. It can go on after 09:00.`]);
    at.again();
    expect((await at.all(source, ONE))[0]).toBe(0);
    // Asking for more in vain takes nothing from the others
    const [n, no] = await at.all(source, OTHERS[0]!);
    expect(n).toBe(source.most - half);
    expect(no).toBe(`${source.name} has been asked ${source.most} times in the last hour, the most this server does. It can go on after 09:00.`);
    // Then it's nobody's fault
    expect((await at.all(source, ONE))[1]).toContain(`has been asked ${source.most} times`);
    expect(at.sent).toBe(source.most);
  });

  test("is never asked more than that, however many callers there are, and again after an hour", async () => {
    const at = sharing();
    for (const caller of OTHERS) await at.all(source, caller);
    expect(at.sent).toBe(source.most);
    at.clock.at += HOUR - 1;
    for (const caller of OTHERS) await at.all(source, caller);
    expect(at.sent).toBe(source.most);
    at.clock.at += 1;
    expect((await at.all(source, ONE))[0]).toBe(half);
  });
});

test("one source that's used up takes nothing from another, and the half comes back bit by bit", async () => {
  const [first, second] = SOURCES as [(typeof SOURCES)[number], (typeof SOURCES)[number]];
  const at = sharing();
  await at.ask(first, ONE);
  at.clock.at += 30 * MINUTE;
  await at.all(first, ONE);
  await at.ask(second, ONE);
  at.clock.at += 30 * MINUTE;
  expect(await at.all(first, ONE)).toEqual([1, expect.stringContaining("It can go on after 09:30.")]);
});

test("an address is one of 64, and no more can be told from it", () => {
  const groups = new Set(Array.from({ length: 5_000 }, (_, i) => groupOf(`10.0.${i >> 8}.${i & 255}`)));
  expect([groups.size, Math.min(...groups), Math.max(...groups)]).toEqual([64, 0, 63]);
});

describe("the queue for a source", () => {
  /** Runs what's asked for, one at a time, when the test says so */
  function queue() {
    const alone = turns();
    const begun: string[] = [];
    const ends: ((err?: Error) => void)[] = [];
    const settled = () => new Promise((r) => setTimeout(r));
    return {
      begun,
      ask: (caller: string, name: string, source = "a") =>
        askingFor(caller, () =>
          alone(source, () => {
            begun.push(name);
            return new Promise<string>((done, failed) => ends.push((err) => (err ? failed(err) : done(name))));
          }),
        ),
      async end(err?: Error) {
        ends.shift()!(err);
        await settled();
      },
      settled,
    };
  }

  test("lets one at a time ask, and the callers take turns", async () => {
    const q = queue();
    const all = [q.ask("one", "1a"), q.ask("one", "1b"), q.ask("one", "1c"), q.ask("one", "1d"), q.ask("two", "2a"), q.ask("three", "3a"), q.ask("two", "2b")];
    await q.settled();
    expect(q.begun).toEqual(["1a"]);
    for (let i = 0; i < all.length; i++) await q.end();
    expect(q.begun).toEqual(["1a", "1b", "2a", "3a", "1c", "2b", "1d"]);
    expect(await Promise.all(all)).toEqual(["1a", "1b", "1c", "1d", "2a", "3a", "2b"]);
    // And begins anew when it has been empty
    const next = q.ask("one", "1e");
    await q.settled();
    await q.end();
    expect(await next).toBe("1e");
  });

  test("goes on after a failure, and one source doesn't wait for another", async () => {
    const q = queue();
    const all = [q.ask("one", "1a"), q.ask("two", "2a"), q.ask("two", "other", "b")];
    const failed = expect(all[0]).rejects.toThrow("no");
    await q.settled();
    expect(q.begun).toEqual(["1a", "other"]);
    await q.end(new Error("no"));
    await failed;
    expect(q.begun).toEqual(["1a", "other", "2a"]);
    await q.end();
    await q.end();
    expect(await Promise.all(all.slice(1))).toEqual(["2a", "other"]);
  });
});
