/** How many requests are answered, and how one is refused. */
import packageJson from "../../package.json" with { type: "json" };
import { MOST } from "./own.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Of a request. A question takes less than one of these */
export const MOST_KB = 64;
/**
 * Questions in one request: older assistants can send several. A Worker on the
 * free plan may send 50 requests for one that it got. After those a source would
 * seem to be silent, and be left alone for a while, for everybody.
 */
export const MOST_AT_ONCE = 5;
export const REPOSITORY = packageJson.repository.url.replace(/^git\+|\.git$/g, "");

const said = (n: number): string => n.toLocaleString("en");

/**
 * The requests of the last hour, only in memory: the addresses belong nowhere
 * else, and the free plan has only so many writes a day. So it begins anew when
 * Cloudflare ends the object, which it does after some quiet seconds, and not
 * during a flood.
 */
export class LastHour {
  private asked: { by: string; at: number }[] = [];

  /** Counts these requests, or gives what to tell and for how long */
  count(by: string, requests: number, now = Date.now()): { why: string; waitMs: number } | undefined {
    this.asked = this.asked.filter(({ at }) => at > now - HOUR);
    const full = [
      { all: this.asked, most: MOST.fromAll, why: `This public server answers at most ${said(MOST.fromAll)} requests an hour, and it has.` },
      { all: this.asked.filter((one) => one.by === by), most: MOST.fromOne, why: `This public server answers at most ${said(MOST.fromOne)} requests an hour from one internet address, and yours has sent them. Many people's assistants can share one.` },
    ]
      .filter(({ all, most }) => all.length + requests > most)
      .map(({ all, most, why }) => ({ why, waitMs: all[all.length + requests - most - 1]!.at + HOUR - now }));
    if (full.length) return full.reduce((a, b) => (b.waitMs > a.waitMs ? b : a));
    this.asked.push(...Array.from({ length: requests }, () => ({ by, at: now })));
    return undefined;
  }
}

/** How many questions are in a request's body */
export const requestsIn = (body: unknown): number => (Array.isArray(body) ? Math.max(1, body.length) : 1);

/** A no in the protocol's own form: an MCP client gives its text to whoever asked. `body` is the request's */
export function refuse(status: number, message: string, { body, waitMs, headers }: { body?: unknown; waitMs?: number; headers?: Record<string, string> } = {}): Response {
  const id = (body as { id?: unknown } | null | undefined)?.id;
  const wait = waitMs === undefined ? "" : ` Try again in ${minutes(waitMs)}. Your own copy of it has no such limit: ${REPOSITORY}`;
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message: `${message}${wait}` }, id: typeof id === "string" || typeof id === "number" ? id : null },
    { status, headers: { ...headers, "Cache-Control": "no-store", ...(waitMs !== undefined && { "Retry-After": String(Math.ceil(waitMs / 1000)) }) } },
  );
}
function minutes(ms: number): string {
  const n = Math.ceil(ms / MINUTE);
  return `${n} ${n === 1 ? "minute" : "minutes"}`;
}
