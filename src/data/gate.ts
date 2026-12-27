/**
 * The way to every kitchen: how often its host is asked, how long it's left
 * alone after a failure, and what's kept of its answers. Everything it knows is in
 * the storage, so another process, or the server after a restart, knows it too.
 */
import { createHash } from "node:crypto";
import type { Kept } from "../kept.ts";
import { Tell } from "../tell.ts";
import { clock } from "../when.ts";
import { type Answer, NoAnswer, pauseOf, type Send } from "./send.ts";

const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** So long a failure is remembered. Waiting for a kitchen that's down takes long each time */
export const AWAY = 2 * MINUTE;
/** For so long a list isn't read again, and for so long an older one is better than none when that fails */
export interface Times {
  fresh: number;
  ends: number;
}
const SCHOOLS: Times = { fresh: DAY, ends: 14 * DAY };
export const RECIPES: Times = { fresh: 7 * DAY, ends: 60 * DAY };
export const ONE_RECIPE: Times = { fresh: 30 * DAY, ends: 60 * DAY };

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

/** Runs one at a time for each host: on a computer over all of its processes */
export type Alone = <T>(name: string, run: () => Promise<T>) => Promise<T>;

export interface Question {
  /** Sent as JSON, in a POST */
  body?: unknown;
  /** The school, when it's about only one: an error there says little about the others */
  school?: string;
  /** What's asked for may be out of date, and that may be why it fails. So an error says nothing about the school or the kitchen */
  doubt?: boolean;
  /** Only an addition to a menu. When it fails, the menus can still be asked for */
  extra?: boolean;
}

/** What rests after a failure, by its id in the storage */
type Asked = { id: string; name: string };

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

  constructor(kept: Kept, send: Send, alone: Alone) {
    this.kept = kept;
    this.send = send;
    this.alone = alone;
  }

  now = (): number => this.kept.now();
  named: Kept["named"] = (...parts) => this.kept.named(...parts);

  /**
   * What's kept under a name, or what `load` brings, kept for as long as `ms` says.
   * One that isn't `good` is read again, and stays until that has worked.
   * Whoever asks for the same meanwhile waits for it. `load` can't use this for the
   * same host: it would wait for itself.
   */
  async keep<T>({ host }: Kitchen, name: string, load: () => Promise<T>, ms: (value: T) => number, good: (value: T) => boolean = () => true): Promise<T> {
    const kept = () => {
      const had = this.kept.get<T>(name);
      return had !== undefined && good(had) ? had : undefined;
    };
    const had = kept();
    if (had !== undefined) return had;
    return this.alone(host.id, async () => {
      const meanwhile = kept();
      if (meanwhile !== undefined) return meanwhile;
      const value = await load();
      this.write(name, value, ms(value));
      return value;
    });
  }

  /** What hardly changes: a day old at most, or what `times` says. When it can't be read again, the last one with the reason. */
  async list<T>({ host }: Kitchen, name: string, load: () => Promise<T>, times = SCHOOLS): Promise<Listed<T>> {
    const fresh = () => {
      const had = this.kept.get<List<T>>(name);
      return { had, good: had && this.now() - had.at < times.fresh ? had : undefined };
    };
    const { had, good } = fresh();
    if (good) return good;
    try {
      return await this.alone(host.id, async () => {
        const meanwhile = fresh().good;
        if (meanwhile) return meanwhile;
        const list = { at: this.now(), value: await load() };
        this.write(name, list, times.ends);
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
    const question = { id: this.named("question", createHash("sha256").update(`${url} ${sent}`).digest("base64url")), name: kitchen.name };
    // … or everything about this school, when there's no answer or an error. Otherwise one school's trouble in two weeks would look like two
    const about = school === undefined || extra ? question : { id: this.named(doubt ? "doubt" : "school", school), name: kitchen.name };
    const { body: text } = await this.answer(kitchen, question, about, extra || doubt, url, sent, accept);
    try {
      return understand(text);
    } catch {
      // Whatever was thrown: its text could hold a part of the answer
      throw this.failed(question, "answered in a form that this server doesn't know");
    }
  }

  /** An answer of 200, or a Tell with the reason. */
  private async answer(kitchen: Kitchen, question: Asked, about: Asked, apart: boolean, url: string, body?: string, accept?: string): Promise<Answer> {
    const { host } = kitchen;
    for (const { id } of [host, kitchen, about, question]) {
      const away = this.kept.get<{ why: string }>(`away ${id}`);
      if (away) throw new Tell(away.why);
    }
    const count = () => this.kept.allow({ what: `asked ${host.id}`, most: host.most, ms: HOUR });
    const allowed = count();
    if (!allowed.ok) throw new Tell(`${host.name} has been asked ${host.most} times in the last hour, the most this server does. It can go on after ${this.after(allowed.waitMs)}.`);
    const trouble = (what: string) => {
      // On its own too: after a doubt the school is asked about again at once
      this.failed(question, what);
      return apart ? this.failed(about, what) : this.trouble(kitchen, about, what);
    };
    let answer: Answer;
    try {
      answer = await this.send(url, { ...LIMITS, again: () => count().ok }, body, accept);
    } catch (err) {
      if (err instanceof NoAnswer) throw trouble("didn't answer");
      throw err;
    }
    // A no comes from the host, and is for everything on it
    const pause = pauseOf(answer, this.now());
    if (pause !== undefined) throw this.failed(host, "turned this server's request away", pause);
    const error = `answered with an error (${answer.status})`;
    if (answer.status >= 500) throw trouble(error);
    if (answer.status !== 200) throw this.failed(question, error);
    return answer;
  }

  /** One that fails can be the only one, and then the others mustn't wait for it. A second one is the whole kitchen's trouble, and it's left alone. It's never the same one again: that rests for as long. */
  private trouble(kitchen: Kitchen, about: Asked, what: string): Tell {
    const name = `trouble ${kitchen.id}`;
    const second = this.kept.get(name) !== undefined;
    this.kept.put(name, 1, AWAY);
    return this.failed(second ? kitchen : about, what);
  }
  /** Remembers that it's in trouble, and says so. */
  private failed({ id, name }: Asked, what: string, ms = AWAY): Tell {
    const why = `${name} ${what}. It's asked again after ${this.after(ms)}.`;
    this.kept.put(`away ${id}`, { why }, ms);
    return new Tell(why);
  }
  /** Up to a day: then a clock is enough. The minute after, so that it's true from its start on */
  private after = (ms: number): string => clock(this.now() + ms + MINUTE - 1);
}
