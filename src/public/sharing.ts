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

/** In the public server the only limits that are kept are the sources'. One caller gets half of each, and what's left is for the others. */
export class SharedKept extends Kept {
  override allow(...limits: Limit[]): ReturnType<Kept["allow"]> {
    const halves = limits.map((limit) => ({ ...limit, what: `${limit.what} by ${groupOf(caller())}`, most: Math.ceil(limit.most / 2) }));
    const allowed = super.allow(...limits, ...halves);
    if (allowed.ok || limits.some((limit) => this.isFull(limit))) return allowed;
    const [{ what, most }] = limits as [Limit];
    const source = SOURCES.find(({ id }) => what.endsWith(` ${id}`))?.name ?? "This source";
    throw new Tell(`${source} is asked at most ${most} times an hour, and your assistant's internet address has used its half. The rest is for others. It can go on after ${clock(this.now() + allowed.waitMs + 59_999)}.`);
  }
  private isFull = ({ what, most, ms }: Limit): boolean => (this.get<number[]>(`times ${what}`) ?? []).filter((at) => at > this.now() - ms).length >= most;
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
