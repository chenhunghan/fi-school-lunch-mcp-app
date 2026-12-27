/** How many requests are answered, and how one is refused. */
import packageJson from "../../package.json" with { type: "json" };
import { MOST } from "./own.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Of a request. A question takes less than one of these */
export const MOST_KB = 64;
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

  /** Counts a request, or gives what to tell and for how long */
  count(by: string, now = Date.now()): { why: string; waitMs: number } | undefined {
    this.asked = this.asked.filter(({ at }) => at > now - HOUR);
    const own = this.asked.filter((one) => one.by === by);
    const from = "from one internet address or network, and yours has sent them. Many people's assistants can share one.";
    const full = [
      { all: this.asked, most: MOST.fromAll, ms: HOUR, why: `${said(MOST.fromAll)} requests an hour, and it has.` },
      { all: own, most: MOST.fromOne, ms: HOUR, why: `${said(MOST.fromOne)} requests an hour ${from}` },
      { all: own.filter(({ at }) => at > now - MINUTE), most: MOST.inMinute, ms: MINUTE, why: `${said(MOST.inMinute)} requests a minute ${from}` },
    ]
      .filter(({ all, most }) => all.length >= most)
      .map(({ all, most, ms, why }) => ({ why: `This public server answers at most ${why}`, waitMs: all.at(-most)!.at + ms - now }));
    if (full.length) return full.reduce((a, b) => (b.waitMs > a.waitMs ? b : a));
    this.asked.push({ by, at: now });
    return undefined;
  }
}

/** The id of the question in this text, which an answer has to repeat */
function idIn(text: string): string | number | null {
  try {
    const id = (JSON.parse(text) as { id?: unknown } | null)?.id;
    return typeof id === "string" || typeof id === "number" ? id : null;
  } catch {
    return null;
  }
}

/** A no in the protocol's own form: an MCP client gives its text to whoever asked. `question` is the request's body */
export function refuse(status: number, message: string, { question = "", waitMs, headers }: { question?: string; waitMs?: number; headers?: Record<string, string> } = {}): Response {
  const wait = waitMs === undefined ? "" : ` Try again in ${minutes(waitMs)}. Your own copy of it has no such limit: ${REPOSITORY}`;
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message: `${message}${wait}` }, id: idIn(question) },
    { status, headers: { ...headers, "Cache-Control": "no-store", ...(waitMs !== undefined && { "Retry-After": String(Math.ceil(waitMs / 1000)) }) } },
  );
}
function minutes(ms: number): string {
  const n = Math.ceil(ms / MINUTE);
  return `${n} ${n === 1 ? "minute" : "minutes"}`;
}
