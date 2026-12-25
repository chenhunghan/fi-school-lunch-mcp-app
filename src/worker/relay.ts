/**
 * Where requests for the menus leave from. Cloudflare runs the Worker's `fetch`
 * handler in Finland (`placement` in wrangler.jsonc), but not the object, which
 * stays where it was made. So the object still decides what's asked and when,
 * and has the handler that called it send each request.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { type RpcStub, waitUntil } from "cloudflare:workers";
import { begin, read, send, type Send } from "../data/send.ts";
import { type Env, mine } from "./env.ts";

/**
 * Nothing when a service gave no answer: an error would lose its class on the
 * way. It throws only when the handler is gone, also when it's asked for nothing.
 * The answer's body is read in the object: on the free plan a handler has 10 ms
 * of computing time, and one question can bring a megabyte.
 */
export type Relay = (url?: string, ms?: number, body?: string, accept?: string) => Promise<Response | undefined>;

/** In the handler: a call to the object that may ask a service. */
export function visit<T>(env: Env, call: (object: ReturnType<typeof mine>, relay: Relay) => T): T {
  let letGo = (): void => undefined;
  // An assistant that gives up doesn't cut it off: Cloudflare keeps the handler for up to 30 more seconds
  waitUntil(new Promise<void>((resolve) => (letGo = resolve)));
  const relay: Relay = async (url, ms, body, accept) => {
    if (url === undefined) return undefined;
    const late = new AbortController();
    setTimeout(() => late.abort(), ms);
    return begin(url, late.signal, body, accept).catch(() => undefined);
  };
  return call(mine(env), Object.assign(relay, { [Symbol.dispose]: letGo }));
}

const current = new AsyncLocalStorage<{ relay: Relay | undefined }>();

/** In the object: what `run` asks of a service goes through `relay`, also when it has to wait for its turn and while its answer is streamed. */
export async function through(relay: Relay, run: () => Promise<Response>): Promise<Response> {
  // A streamed answer has only begun when the call returns, so this has a function of its own. The one
  // that was given has to go too: the runtime leaves it, and complains in the log when it finds it
  const given = relay as RpcStub<Relay>;
  const kept = given.dup();
  given[Symbol.dispose]();
  let held = true;
  const letGo = () => {
    if (held) kept[Symbol.dispose]();
    held = false;
  };
  try {
    const answer = await current.run({ relay: kept as unknown as Relay }, run);
    if (answer.body) return new Response(watched(answer.body, letGo), answer);
    letGo();
    return answer;
  } catch (err) {
    letGo();
    throw err;
  }
}

/** The same stream, which tells when it has ended, also when its reader leaves before that */
function watched(stream: ReadableStream<Uint8Array>, ended: () => void): ReadableStream<Uint8Array> {
  const reader = stream.getReader();
  return new ReadableStream({
    async pull(to) {
      try {
        const { done, value } = await reader.read();
        if (!done) return to.enqueue(value);
        ended();
        to.close();
      } catch (err) {
        ended();
        throw err;
      }
    },
    cancel(why) {
      ended();
      return reader.cancel(why);
    },
  });
}

/** So long the handler has to say that it's still there */
const THERE_MS = 2_000;
const isThere = async (relay: Relay): Promise<boolean> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const silent = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), THERE_MS);
  });
  try {
    return await Promise.race([relay().then(() => true), silent]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
};

/**
 * From the object itself when there's no handler: for the version before an
 * update, and once the handler is gone, long after its assistant. What was with
 * it then is asked for once more, because others may be waiting for the same.
 */
export const relayed: Send = async (url, limits, body, accept) => {
  const way = current.getStore();
  if (!way?.relay) return send(url, limits, body, accept);
  const { relay } = way;
  try {
    return await read(limits, () => relay(url, limits.ms, body, accept));
  } catch (err) {
    if (await isThere(relay)) throw err;
    way.relay = undefined;
    return send(url, limits, body, accept);
  }
};
