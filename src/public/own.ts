/**
 * All that's only this project's in its public server, beside public.json. The
 * other files in this folder name no source, tool or town, and are the same in
 * every project that has them.
 */
import { Answers } from "../answers.ts";
import { AWAY, type Gate, type Host, HOSTS } from "../data/gate.ts";
import { sourcesOver } from "../data/readers.ts";
import { cookbooks } from "../data/recipes.ts";
import { Recipes } from "../recipes.ts";
import type { SayWhen } from "../say.ts";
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
  en: "What the sources answer is kept for a while for whoever asks next. So the times of the notes can show which of the 64 groups something was looked up for, but not for whom. A school's menu is kept for up to 3 hours, and which groups of pupils it has for up to 15 days, or later if nobody asks for anything new. Whoever runs this server can see from that which schools were asked about, and which meals' ingredients, but not what you typed or who you are. Others can sometimes tell that somebody has asked about a school lately, but never who. A kept answer comes faster, and when a kitchen can't be asked, only a kept menu is there. For a week after a school's groups have changed, an answer can also name the ones before.",
  fi: "Lähteiden vastaukset säilytetään jonkin aikaa seuraavaa kysyjää varten. Merkintöjen ajoista voi siis päätellä, minkä ryhmän kysymystä varten jotakin haettiin, mutta ei sitä, kuka kysyi. Koulun ruokalista säilytetään enintään 3 tuntia ja tieto koulun ruokailuryhmistä enintään 15 päivää tai pidempään, jos kukaan ei kysy mitään uutta. Palvelimen ylläpitäjä näkee niistä, mistä kouluista on kysytty ja minkä aterioiden ainesosia on katsottu, mutta ei sitä, mitä kirjoitit tai kuka olet. Muut voivat joskus päätellä, että joku on hiljattain kysynyt jostakin koulusta, mutta eivät koskaan sitä, kuka. Säilytetty vastaus tulee nopeammin, ja kun keittiöltä ei voi kysyä, saatavilla on vain säilytetty ruokalista. Kun koulun ryhmät ovat vaihtuneet, vastauksessa voi vielä viikon ajan näkyä myös aiempi ryhmä.",
};

/**
 * How old something can be, and never when it was read: that would show when somebody
 * else has asked about the same school. The lists of schools and the page with all
 * recipes are read for everybody at once, so they keep their day.
 */
const AGES: SayWhen = {
  menu: () => "at most 3 hours old",
  groups: () => "Which groups this school has can be up to a week old.",
  oldGroups: () => "This school's groups can be up to 8 days old",
  again: () => `Ask again in ${AWAY / 60_000} minutes.`,
};

/** Recipes are other people's texts: only those under an open licence are given to everyone. A new one has to be added here. If it has a page for each recipe, the day when that was read would show that somebody opened it */
const OPEN = new Set(["hel"]);

/** Makes a server for each request, with the same tools as a person's own */
export function serverOver(gate: Gate): () => ReturnType<typeof createServer> {
  gate.say = AGES;
  const answers = new Answers(sourcesOver(gate), gate.now, AGES);
  const recipes = new Recipes(cookbooks(gate).filter((book) => OPEN.has(book.id)));
  return () => createServer(answers, recipes);
}
