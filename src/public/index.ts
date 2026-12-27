/**
 * The public server: the same tools for everybody, without a sign-in. A Worker of
 * its own (wrangler.public.jsonc), never a setting of a person's own server.
 * Nothing is logged.
 */
import { readRequestBody } from "@modelcontextprotocol/server";
import { misaddressed } from "../worker/address.ts";
import { visit } from "../worker/relay.ts";
import { callerOf } from "./caller.ts";
import { MOST_KB, refuse } from "./limits.ts";
import { everyones, type PublicEnv } from "./object.ts";
import { card, page } from "./pages.ts";

export { PublicServer } from "./object.ts";

async function mcp(request: Request, env: PublicEnv): Promise<Response> {
  if (request.method !== "POST") return refuse(405, "This address takes only POST.", { headers: { Allow: "POST" } });
  // Read here and not in the object, which a slow sender would keep awake
  const read = await readRequestBody(request, MOST_KB * 1024);
  if (read.tooLarge) return refuse(413, `This server takes at most ${MOST_KB} KB in one request.`);
  // Not the cookies or the token that somebody may send by mistake. The protocol adds Mcp- headers as it grows
  const headers = new Headers([...request.headers].filter(([name]) => /^(accept|content-type|last-event-id|mcp-.+)$/.test(name)));
  try {
    return await visit(everyones(env), (object, relay) => object.answerAnyone(new Request(request.url, { method: "POST", headers, body: read.text }), callerOf(request), relay));
  } catch {
    // Cloudflare's reason could be that the day's free share is used up. It isn't passed on, because its text could hold what was asked
    return refuse(503, "This public server can't answer now. It may have used up its day, and the next one starts at midnight UTC.");
  }
}

const POPPY = "/.well-known/poppy.json";
/** The list of servers' own file for assistants, when it's known where that is */
function poppy(home = ""): Response | undefined {
  const url = URL.canParse(POPPY, home) ? new URL(POPPY, home) : undefined;
  return url?.protocol === "https:" ? Response.redirect(url.href, 302) : undefined;
}

export default {
  async fetch(request, env) {
    const wrong = misaddressed(request);
    if (wrong) return wrong;
    const { pathname } = new URL(request.url);
    if (pathname === "/mcp") return mcp(request, env);
    if (pathname === "/mcp/server-card") return card(request);
    const reads = request.method === "GET" || request.method === "HEAD";
    if (pathname === "/" && reads) return page(request);
    return (pathname === POPPY && reads && poppy(env.HOME)) || new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<PublicEnv>;
