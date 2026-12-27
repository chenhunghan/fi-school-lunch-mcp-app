/**
 * All that's only this project's in its public server, beside public.json. The
 * other files in this folder name no source, tool or town, and are the same in
 * every project that has them.
 */
import { Answers } from "../answers.ts";
import { type Gate, type Host, HOSTS } from "../data/gate.ts";
import { sourcesOver } from "../data/readers.ts";
import { cookbooks } from "../data/recipes.ts";
import { Recipes } from "../recipes.ts";
import { createServer } from "../server.ts";

/**
 * Requests at most, in a minute from one address, and in an hour from all of them.
 * public.json says them too. One at a time is worked on, so the minute's number says
 * how long one address can hold up everybody: the dearest question, words that fit
 * every school, takes 7 ms. That's a second or two (measured on a computer in
 * December 2026, not on Cloudflare).
 */
export const MOST = { inMinute: 200, fromAll: 3_000 };

/**
 * The services that have a limit, by their ids in the storage. Of one that isn't
 * `alike`, each caller gets a share. All recipes are on one page, which the first who
 * asks brings for everybody.
 */
export const SOURCES: { id: string; name: string; most: number; alike?: boolean }[] = Object.values(HOSTS).map((host: Host) => ({ ...host, alike: host === HOSTS.palvelukeskus }));

/** What the page says about what's kept, right after what's true of every public server */
export const KEPT = {
  en: "What the sources answer is kept for a while for whoever asks next. So the times of the notes can show which of the 64 groups something was looked up for, but not for whom.",
  fi: "Lähteiden vastaukset säilytetään jonkin aikaa seuraavaa kysyjää varten. Merkintöjen ajoista voi siis päätellä, minkä ryhmän kysymystä varten jotakin haettiin, mutta ei sitä, kuka kysyi.",
};

/** Recipes are other people's texts: only those under an open licence are given to everyone. A new one has to be added here */
const OPEN = new Set(["hel"]);

/** Makes a server for each request, with the same tools as a person's own */
export function serverOver(gate: Gate): () => ReturnType<typeof createServer> {
  const answers = new Answers(sourcesOver(gate));
  const recipes = new Recipes(cookbooks(gate).filter((book) => OPEN.has(book.id)));
  return () => createServer(answers, recipes);
}
