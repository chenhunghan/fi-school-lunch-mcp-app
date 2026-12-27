/** What keeps one caller from using up what everybody shares: the sources' requests an hour, and the queue for each source. */
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import type { Alone } from "../data/gate.ts";
import { Kept, type Limit } from "../kept.ts";
import { Tell } from "../tell.ts";
import { clock } from "../when.ts";
import { SOURCES } from "./own.ts";

/**
 * How much of a source somebody has used must still be known when Cloudflare has
 * ended the object, which it does after some quiet seconds. So it's in the
 * storage, but never an address: only which of 64 groups it belongs to, and a
 * 64th of the internet says nothing about anybody.
 */
const GROUPS = 64;
export const groupOf = (caller: string): number => createHash("sha256").update(caller).digest()[0]! % GROUPS;

const current = new AsyncLocalStorage<string>();
/** Whatever `run` asks of a source is asked for this caller */
export const askingFor = <T>(caller: string, run: () => T): T => current.run(caller, run);
const caller = (): string => current.getStore() ?? "";

/** In the public server the only limits that are kept are the sources'. One caller gets half of what the others have left, so there's something for the next one. */
export class SharedKept extends Kept {
  override allow(limit: Limit): ReturnType<Kept["allow"]> {
    const own = { ...limit, what: `${limit.what} by ${groupOf(caller())}` };
    const all = this.used(limit);
    if (all >= limit.most) return super.allow(limit);
    const allowed = super.allow(limit, { ...own, most: Math.ceil((limit.most - (all - this.used(own))) / 2) });
    if (allowed.ok) return allowed;
    const source = SOURCES.find(({ id }) => limit.what.endsWith(` ${id}`))?.name ?? "This source";
    throw new Tell(`${source} is asked at most ${limit.most} times an hour. Your assistant's internet address, and addresses counted together with yours, have used their share, and the rest is for others. Ask again after ${clock(this.now() + allowed.waitMs + 59_999)}.`);
  }
  private used = ({ what, ms }: Limit): number => (this.get<number[]>(`times ${what}`) ?? []).filter((at) => at > this.now() - ms).length;
}

/** For each source one at a time. The callers take turns, so nobody waits for all of somebody else's questions. */
export function turns(): Alone {
  const sources = new Map<string, Map<string, (() => void)[]>>();
  return async (source, run) => {
    const waiting = sources.get(source);
    if (!waiting) sources.set(source, new Map());
    else
      await new Promise<void>((go) => {
        const by = caller();
        waiting.set(by, [...(waiting.get(by) ?? []), go]);
      });
    try {
      return await run();
    } finally {
      const [next] = sources.get(source)!;
      if (!next) sources.delete(source);
      else {
        const [by, [go, ...later]] = next;
        const queue = sources.get(source)!;
        // To the end of the row, behind everyone else
        queue.delete(by);
        if (later.length) queue.set(by, later);
        go!();
      }
    }
  };
}
