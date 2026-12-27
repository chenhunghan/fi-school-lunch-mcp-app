/**
 * The way to every kitchen: how often its host is asked, how long it's left
 * alone after a failure, and what's kept of its answers. Everything it knows is in
 * the storage, so another process, or the server after a restart, knows it too.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import type { Kept } from "../kept.ts";
import { TIMES } from "../say.ts";
import { Tell } from "../tell.ts";
import { clock } from "../when.ts";
import { type Answer, NoAnswer, pauseOf, type Send } from "./send.ts";

const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** So long a failure is remembered. Waiting for a kitchen that's down takes long each time */
export const AWAY = 2 * MINUTE;
/** Whether a list that was read then needn't be read again, and for how long an old one is better than none when that fails */
export interface Times<T = unknown> {
  isGood: (at: number, now: number) => boolean;
  ends: number | ((value: T) => number);
}
const within = (ms: number) => (at: number, now: number): boolean => now - at < ms;
const SCHOOLS: Times = { isGood: within(DAY), ends: 14 * DAY };
export const RECIPES: Times = { isGood: within(7 * DAY), ends: 60 * DAY };
export const ONE_RECIPE: Times = { isGood: within(30 * DAY), ends: 60 * DAY };

export interface Host {
  /** For the storage, and in HOST_IDS */
  id: string;
  name: string;
  /** Requests an hour at most */
  most: number;
}
/** One program on a host. Espoo's and Vantaa's are on the same one, and either can fail alone */
export interface Kitchen {
  id: string;
  name: string;
  host: Host;
}

export const HOSTS = {
  helsinki: { id: "helsinki", name: "Helsinki's menu service", most: 60 },
  cgi: { id: "cgi", name: "Espoo's and Vantaa's menu service", most: 60 },
  palmia: { id: "palmia", name: "Palmia", most: 40 },
  mealdoo: { id: "mealdoo", name: "Kauniainen's menu service", most: 30 },
  palvelukeskus: { id: "palvelukeskus", name: "Palvelukeskus Helsinki", most: 10 },
  kaarea: { id: "kaarea", name: "Kaarea", most: 20 },
  nuorten: { id: "nuorten", name: "Nuorten Helsinki", most: 20 },
  espoofi: { id: "espoofi", name: "Espoo's website", most: 10 },
} as const satisfies Record<string, Host>;
/** On a computer, a reset waits for all of them */
export const HOST_IDS = Object.keys(HOSTS);

/** A whole answer has to be there in this time, and isn't larger than this */
const LIMITS = { ms: 20_000, bytes: 2_000_000 };
/** A question that has taken so long, also waiting for its turn, asks for nothing more. Assistants give up after about a minute, and the last answer can take 20 seconds */
export const PATIENCE = 25_000;

const question = new AsyncLocalStorage<{ since?: number }>();
/** All that `run` asks for is one question. It begins with the first of it */
export const oneQuestion = <T>(run: () => T): T => question.run({}, run);

/** Runs one at a time for each host: on a computer over all of its processes */
export type Alone = <T>(name: string, run: () => Promise<T>) => Promise<T>;

export interface Question {
  /** Sent as JSON, in a POST */
  body?: unknown;
  /** The school, when it's about only one: an error there says little about the others */
  school?: string;
  /** What's asked for may be out of date, and that may be why there's an error. So an error says nothing about the school or the kitchen. Silence does, as always */
  doubt?: boolean;
  /** Only an addition to a menu. When it fails, the menus can still be asked for */
  extra?: boolean;
}

/** What rests after a failure of a question, by the ids in the storage */
interface Rests {
  question: string;
  /** After an error */
  error: string;
  /** After silence */
  silence: string[];
  /** The kitchen, or all of its additions, when it's the second failure */
  all: string;
  /** An error is no sign of the kitchen's trouble */
  apart: boolean;
}

export interface List<T> {
  at: number;
  value: T;
}
/** `old`: why it couldn't be read again */
export type Listed<T> = List<T> & { old?: string };

export class Gate {
  private kept: Kept;
  private send: Send;
  private alone: Alone;
  /** Another one in a server for everybody */
  say = TIMES;

  constructor(kept: Kept, send: Send, alone: Alone) {
    this.kept = kept;
    this.send = send;
    this.alone = alone;
  }

  now = (): number => this.kept.now();
  /** How long the question that asks has taken. The first call begins the count */
  private taken(): number {
    const now = this.now();
    const asking = question.getStore();
    return asking ? now - (asking.since ??= now) : 0;
  }
  named: Kept["named"] = (...parts) => this.kept.named(...parts);

  /**
   * Runs it when its turn at this host has come. After PATIENCE it asks for nothing
   * then, but another question may have brought the same by that time. So it waits
   * for as long as an answer to one that was asked in time can take. A question that
   * has taken too long already doesn't begin to wait.
   */
  private async turn<T>(kitchen: Kitchen, run: () => Promise<T>): Promise<T> {
    const taken = this.taken();
    if (taken >= PATIENCE) throw this.late(kitchen);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(this.late(kitchen)), PATIENCE + LIMITS.ms - taken);
    });
    try {
      return await Promise.race([this.alone(kitchen.host.id, run), late]);
    } finally {
      clearTimeout(timer);
    }
  }
  private late = ({ id, host }: Kitchen): Tell => this.away([host.id, id]) ?? new Tell(`${host.name} wasn't asked, because the answers before took too long. Ask again in a minute.`);
  /** Why one of these rests */
  private away(ids: string[]): Tell | undefined {
    const [first] = ids.flatMap((id) => this.kept.get<{ why: string }>(`away ${id}`) ?? []);
    return first && new Tell(first.why);
  }

  /**
   * What's kept under a name, or what `load` brings, kept for as long as `ms` says,
   * from when it was asked for: an answer can take long, and is as old as its question.
   * Whoever asks for the same meanwhile waits for it. `load` can't use this for the
   * same host: it would wait for itself.
   */
  async keep<T>(kitchen: Kitchen, name: string, load: () => Promise<T>, ms: (value: T) => number): Promise<T> {
    const kept = () => this.kept.get<T>(name);
    const had = kept();
    if (had !== undefined) return had;
    return this.turn(kitchen, async () => {
      const meanwhile = kept();
      if (meanwhile !== undefined) return meanwhile;
      const start = this.now();
      const value = await load();
      this.write(name, value, ms(value) - (this.now() - start));
      return value;
    });
  }

  /** What hardly changes: a day old at most, or what `times` says. When it can't be read again, the last one with the reason. */
  async list<T>(kitchen: Kitchen, name: string, load: (had?: T) => Promise<T>, times: Times<T> = SCHOOLS): Promise<Listed<T>> {
    const fresh = () => {
      const had = this.kept.get<List<T>>(name);
      return { had, good: had && times.isGood(had.at, this.now()) ? had : undefined };
    };
    const { had, good } = fresh();
    if (good) return good;
    try {
      return await this.turn(kitchen, async () => {
        const meanwhile = fresh();
        if (meanwhile.good) return meanwhile.good;
        const list = { at: this.now(), value: await load(meanwhile.had?.value) };
        this.write(name, list, typeof times.ends === "number" ? times.ends : times.ends(list.value));
        return list;
      });
    } catch (err) {
      if (!had || !(err instanceof Tell)) throw err;
      return { ...had, old: err.message };
    }
  }

  private write(name: string, value: unknown, ms: number): void {
    try {
      this.kept.put(name, value, ms);
    } catch {
      // Too big for the storage, or no room there. The answer is here all the same, and is only asked for again next time
    }
  }

  /** What `understand` makes of an answer's JSON. One that it can't use is a failure like any other, never an empty list. */
  ask = <T>(kitchen: Kitchen, url: string, understand: (json: unknown) => T, question: Question = {}): Promise<T> => this.about(kitchen, url, (text) => understand(JSON.parse(text)), question);
  /** The same for a web page. */
  askPage = <T>(kitchen: Kitchen, url: string, understand: (html: string) => T): Promise<T> => this.about(kitchen, url, understand, {}, "text/html");

  private async about<T>(kitchen: Kitchen, url: string, understand: (text: string) => T, { body, school, doubt = false, extra = false }: Question, accept?: string): Promise<T> {
    const sent = body === undefined ? undefined : JSON.stringify(body);
    // Only this question rests when its failure says nothing about the others: another school's menu may be fine
    const question = this.named("question", createHash("sha256").update(`${url} ${sent}`).digest("base64url"));
    // … or everything about this school, when there's no answer or an error. Otherwise one school's trouble in two weeks would look like two
    const about = (what: string) => (school === undefined || extra ? question : this.named(what, school));
    const rests = { question, error: about(doubt ? "doubt" : "school"), silence: [about("doubt"), about("school")], all: extra ? `${kitchen.id} extras` : kitchen.id, apart: extra || doubt };
    const { body: text } = await this.answer(kitchen, rests, url, sent, accept);
    try {
      return understand(text);
    } catch {
      // Whatever was thrown: its text could hold a part of the answer
      throw this.failed(kitchen, [question], "answered in a form that this server doesn't know");
    }
  }

  /** An answer of 200, or a Tell with the reason. */
  private async answer(kitchen: Kitchen, { question, error, silence, all, apart }: Rests, url: string, body?: string, accept?: string): Promise<Answer> {
    const { host } = kitchen;
    const away = this.away([host.id, kitchen.id, all, error, question]);
    if (away) throw away;
    if (this.taken() >= PATIENCE) throw this.late(kitchen);
    const count = () => this.kept.allow({ what: `asked ${host.id}`, most: host.most, ms: HOUR });
    const allowed = count();
    if (!allowed.ok) throw new Tell(`${host.name} has been asked ${host.most} times in the last hour, the most this server does. It can go on after ${this.after(allowed.waitMs)}.`);
    let answer: Answer;
    try {
      answer = await this.send(url, { ...LIMITS, again: () => count().ok }, body, accept);
    } catch (err) {
      if (!(err instanceof NoAnswer)) throw err;
      // Everybody in the queue has waited for it, so nothing excuses it: the next ones would wait as long
      throw this.failed(kitchen, [question, ...silence, ...this.trouble(all)], "didn't answer");
    }
    // A no comes from the host, and is for everything on it
    const pause = pauseOf(answer, this.now());
    if (pause !== undefined) throw this.failed(host, [host.id], "turned this server's request away", pause);
    if (answer.status === 200) return answer;
    const why = `answered with an error (${answer.status})`;
    if (answer.status < 500) throw this.failed(kitchen, [question], why);
    throw this.failed(kitchen, [question, error, ...(apart ? [] : this.trouble(all))], why);
  }

  /** One that fails can be the only one, and then the others mustn't wait for it. A second one is the whole kitchen's trouble, and it's left alone. It's never the same one again: that rests for as long. */
  private trouble(all: string): string[] {
    const second = this.kept.get(`trouble ${all}`) !== undefined;
    this.kept.put(`trouble ${all}`, 1, AWAY);
    return second ? [all] : [];
  }
  /** Lets all of these rest, and says who's in trouble. */
  private failed({ name }: { name: string }, rest: string[], what: string, pause?: number): Tell {
    const ms = pause ?? AWAY;
    // A pause is for all schools, so its end shows nothing about one
    const why = `${name} ${what}. ${(pause === undefined ? this.say : TIMES).again(this.after(ms))}`;
    for (const id of new Set(rest)) this.kept.put(`away ${id}`, { why }, ms);
    return new Tell(why);
  }
  /** Up to a day: then a clock is enough. The minute after, so that it's true from its start on */
  private after = (ms: number): string => clock(this.now() + ms + MINUTE - 1);
}
