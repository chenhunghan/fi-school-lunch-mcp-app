# Instructions for agents

An MCP server that tells parents what Finnish schools serve for lunch. It runs on the person's own computer, or in their own Cloudflare account, with the same tools and answers. It only reads. Keep it small. Ask the maintainer before changing a rule.

## Never

- Judge a dish: no "safe", "suitable" or "free of", no filter by diet, no tool that takes a diet or an allergy. A missing code means that the kitchen didn't mark it, and every menu says so.
- Explain a code from its letter, or with another kitchen's or language's legend. An unknown one is "meaning not known".
- Let a failure look like a day without lunch. A kitchen that failed, changed its form or was read in part is named first in the answer.
- Say that a day without a menu is a holiday, or that it isn't published yet: the kitchens don't say which.
- Pick a school that isn't sure: nothing else may fit in any way, in any list or in `elsewhere.ts`. A whole name is sure too, unless another building of that school exists. Otherwise the answer is the choice, with ids that the tool takes. Asking once too often does no harm.
- Shorten a list of ingredients, or give one that may be another dish's, without saying so: its end can have the allergens.
- Write "all schools in …": other kitchens cook too.
- Open a recipe whose name isn't the same, endings aside. Brackets such as "(vegaaninen)" are a part of the name, and "without" (-tta) is never the thing itself. A dish with codes gets the recipe of its name with a word that it may not fit them. Never say that there's none when a list couldn't be read. Every recipe says whose it is, with its link, and that it's no answer about allergies.
- Contact a real service from a test. While developing, fetch an answer once, keep it outside the project and work from that. No real menu and no real recipe goes into this repository, also not one with an open licence. Names of schools are public, but never one that somebody's own child goes to.
- Pass for a browser, send a cookie, or ask more often than `src/data/gate.ts` lets. A refusal is respected.
- Forbid an assistant to use the tools by itself, in a routine or in a summary. They're told to be proactive. The server itself has no schedule and no background work.
- Tell anyone to run `npx fi-school-lunch-mcp-app`: the name on npm isn't ours.

## How it's built

Shared by both versions:

- `src/data/source.ts`: what every kitchen's reader is to the rest. `readers.ts`: all of them.
- `src/data/aromi.ts`: Helsinki, Espoo and Vantaa, one reader and a table of three. A school's groups are kept for up to a week, and read again before a day is called empty. For a week after a change, the ones before are looked at for a day that no new one has. `palmia.ts`, with `tags.ts` for its HTML. `mealdoo.ts`: Kauniainen. What was seen of them: `docs/sources.md`.
- `src/data/elsewhere.ts`: schools whose kitchen isn't here. The only list kept by hand, and it can only say "not here".
- `src/data/gate.ts`: the only way to a service: limits, pauses after a failure, what's kept and for how long. A no is for the whole host, at once. Silence and 5xx are for that list, or for everything about that school, and for the whole kitchen only when a second one fails within two minutes. A 5xx to one in `doubt`, which was asked with what may be out of date, counts for neither. Silence always does, because everybody in the queue waits 20 seconds for it. An `extra` (codes, ingredients) rests alone, and all of the kitchen's extras after a second silence. Any other failure is for that question only. After 25 seconds a question asks for nothing more (`PATIENCE`), and after 45 it no longer waits for its turn either: assistants give up after about a minute. `send.ts` sends.
- `src/data/recipes.ts`: the four sites with recipes, each a `Cookbook`, and what's a heading, an ingredient or a step on their pages. `blocks.ts` reads a page and drops no text but captions and scripts. Lines that aren't understood stay where they are.
- `src/recipes.ts`: which recipe fits a name, and what `lunch_recipe` says.
- `src/schools.ts`: finding a school, with Finnish endings, by the first eight words. It has to stay cheap: in the public server everybody waits for it. `src/when.ts`: days and times in Finland. `src/text.ts`: others' texts made safe.
- `src/answers.ts`: what the tools say. `src/say.ts`: how they say when something was read, or is asked for again. `src/server.ts`: the tools and the instructions for assistants.
- `src/kept.ts`: what's remembered: values by name, each until its time, in SQLite. Synchronous, so nothing comes between reading and writing. A name that shows a school goes through `named()`.

On a computer, `src/local`: `index.ts` is the command, one process for each assistant. They share a folder (`files.ts`), and one lock for each host lets one at a time ask it.

On Cloudflare, `src/worker`:

- `index.ts`: OAuth, limits, and which page. It passes an assistant's request on to one Durable Object, `object.ts`, which does everything else.
- `relay.ts`: where requests for the menus leave from: the Worker's `fetch` handler, which `placement` runs in Finland. It doesn't apply to Durable Objects, so the object decides what's asked and when, has the handler send it, and reads the answer itself: the handler has little computing time. Every call that may ask a kitchen goes through `visit()`. It carries POSTs too, and sends one again, once, after the handler was lost, which counts against the limit: they only read. An assistant that hangs up doesn't end the handler before what's on its way is there. A change of anything would need another way. It's not a way around a refusal: a 403 or 429 counts as soon as it begins (`read()` in `send.ts`).
- `vault.ts`: wrong PINs and disconnected assistants. `keys.ts`: sealing and signing.
- `words.ts`: every text on the pages, in English and Finnish.
- `wrangler.jsonc`: people's copies get resource ids written into it. Never rename a binding, the class or the objects "owner" and "keyring", and only add migrations.
- `docs/update-fi-school-lunch-mcp-app.yml` is the update workflow for people's copies, which don't get `.github/`. The one in `.github/workflows` is the same file. A copy's workflow can't update itself, so its logic is in `scripts/merge-wrangler.mjs`.
- No script named `build`: Cloudflare would run it before each deploy.
- `durable.ts` and `address.ts`: the little that both Workers need.

For everybody, `src/public`: a second Worker, without a sign-in and with the same tools. Nobody's own copy has or needs it.

- It's a Worker, a class and an object of its own (`wrangler.public.jsonc`, with how to deploy it), and never a setting of a person's own server: one mistake would open that. `test/worker/public/apart.test.ts` keeps them apart. The domain and the list that it's in stay out of this repository.
- `public.json` (and `public.schema.json`) says what it is, in English and Finnish. The page, the server card and whoever lists the server take their texts from there.
- `own.ts` has all that's only this project's: the limits' numbers, the sources, what the page says about what's kept, how old an answer says it can be, and whose recipes are given to everyone. That's only a source under an open licence. The other files, and their tests but `lunch.test.ts`, name no source, tool or town, so that another project can take them unchanged. Keep it so.
- `index.ts` refuses what isn't JSON, and a list of several questions, before the object hears of it. One question can't come near the 50 requests that Cloudflare allows for a request (`lunch.test.ts`).
- `limits.ts`: requests of a minute from one address, and of an hour from all, only in memory. One address gets half of what the others have left of the hour (`untilShare`). The minute's number is set by the computing time of the dearest question: measure it again when a tool gets dearer. `sharing.ts`: the same share of a source's hour. That's in the storage, because Cloudflare ends an idle object after some seconds, but by one of 64 groups. Never write an address to the storage, also not hashed, nor a row for a request: the free plan counts them.
- `caller.ts` alone decides who's counted: an address, or the first 48 bits of an IPv6 one.
- An answer never says a time or a day that shows when somebody else has asked about that school. It says how old it can be at most (`AGES` in `own.ts`), which must be true, also for what's used because a kitchen doesn't answer. Two servers, one of which somebody has asked before, must give the same words (`lunch.test.ts`).
- What `noted` in `pages.ts`, `KEPT` in `own.ts` and `SECURITY.md` say about who's remembered, for how long, and what others can still tell, must stay exactly true.
- How much a busy day asks of the kitchens: `docs/sources.md`.

## Adding a kitchen

1. Write in `docs/sources.md` what was seen: address, size, fields, how far ahead, what its robots.txt and terms say.
2. Imitate it in `test/emulator`, with invented dishes in the shape that was seen, and write the test first.
3. `src/data/<name>.ts`: a class that is a `Source`. Ask through `gate.ask`, keep through `gate.keep`. An answer that it can't use throws inside `gate.ask`'s reader, dishes that can't be read are counted in `lost`, a day that can't is `unread`, and when its date isn't known, `undated`.
4. One line in `readers.ts`, and its host in `HOSTS` in `gate.ts`, so that a reset waits for it.
5. A line in `sources` in `public.json`. A new site with recipes stays out of the public server unless its licence is open.

## Work

- `npm run check`, `npm run lint`, `npm test`, `npm run build:local`, `npm run build:check` (both Workers' bundles and their size). `npx playwright install chromium` once.
- `PAGES_OUT=file` saves the pages that the tests see.
- Four tools. Whatever a tool says must be the same in both versions: `test/worker/assistants.test.ts` asks both. In the public server too, but for when something was read.
- Answers are short: a day about 900 characters, a week under 3,000, a recipe and the list of their titles about 3,000, never over 8,000. What's missing comes first, what a missing code means last, and both stay when an answer is shortened. A menu is shortened by whole days, which are named.
- Tests stay on this computer (`test/support/offline.mjs` for Node.js, `--host-resolver-rules` for the browser), and wait for a result, not for a time.
- Each rule has a test that fails without it.
- Pages: one question, few words, English and Finnish, WCAG 2.2 AA.
- A pressed button says that its answer is on its way (`BUSY_SCRIPT` in `src/worker/html.ts`, on every page with a form). Every form must work without the script.
- Exact versions in package.json, the newest MCP SDK, few packages.
- `server.json` is the entry in the official MCP registry. The job `registry` in the release workflow sends it at each release (GitHub's sign-in, no token). It leads only to the README, and an entry can't be erased.
- Comments only for a why that isn't obvious. Conventional commits: release-please makes the releases from them. A change to only the public server is `fix(public)` or `feat(public)`, so that it's released and whoever runs one can deploy it. People's own copies then get an update that changes nothing for them. `chore`, `refactor`, `test` and `docs` make no release.
