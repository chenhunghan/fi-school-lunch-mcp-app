# fi-school-lunch-mcp-app: what's for lunch at school in Finland

Ask Claude, ChatGPT, Muse or another AI assistant what your child gets for lunch at school. For example:

- What's for lunch tomorrow at Ressun peruskoulu?
- What's on this week's menu, and is there a day with fish?
- What's in Wednesday's soup?
- My child liked Thursday's lunch. Is there a recipe for home?
- What do the codes M, G and KM mean on that menu?
- Every evening before a school day, tell me tomorrow's lunch.

Suomeksi: kysy tekoälyavustajalta, mitä koulussa on ruokana huomenna tai tällä viikolla, ja mitä ruoassa on. Voit kysyä suomeksi. Epävirallinen: kaupungit tai keittiöt eivät ole tehneet tätä.

> **Unofficial.** No city, school or kitchen made, checked or approved it.

> **Not for allergies.** Kitchens leave codes out, make mistakes, and change recipes. This shows what they wrote, and never says that a dish is safe. Ask the school's kitchen.

## Which schools

| Where | Whose kitchen | How far ahead |
| --- | --- | --- |
| Helsinki, Espoo, Vantaa | the city's own | some weeks |
| Helsinki, Espoo, Vantaa, Hämeenlinna, Järvenpää, Riihimäki | Palmia, for some schools | this week and next week |
| Kauniainen | the city's own, one menu for all its schools | this week and next week |

**Not in it:** in Helsinki the schools where Compass Group cooks (17 places) and Konepajan lukio and parts of Stadin AO, where Sodexo does. Ask for one of those, and you get a link to that kitchen's own page. Other kitchens and other towns aren't in it either.

An answer looks like this (the dishes are invented):

> Mallikylän koulu, upper classes, Vantaa.
>
> Friday 8 January 2027
> Kasvislounas: Linssipata [L, M, G, KM, VEG, S] · Salaatti
> Lounas: Kalapata [L, G, KM, S] · Salaatti
>
> In Vantaa's menus a code names a diet that the kitchen marks the dish for: L = Laktoositon, M = Maidoton, …

The dishes keep their own names, in Finnish or Swedish, and your assistant can say what they mean. The same letter means something else in another city, so each answer explains its own.

**It can't tell a holiday** from a menu that isn't published yet: the kitchens don't say which. It says so, and when the next lunch is.

## Recipes for home

Some kitchens publish home-size recipes of their school food. Ask for a dish, or for all titles. **Few dishes have one:** of 84 main dishes in some menus for January 2027, 4 had a recipe of the same name.

| From | Seen on 25 December 2026 | Licence of the texts |
| --- | --- | --- |
| Palvelukeskus Helsinki | 41 recipes | CC BY 4.0, says its site |
| Kaarea, Turku | 7 | none stated, © Kaarea Oy |
| Palvelukeskus Helsinki's on Nuorten Helsinki | 7 | none found |
| Espoo Catering | 1 | none found |

- **A home version isn't what the school served.** Amounts and maybe ingredients differ, so it says nothing about allergies.
- **It opens a recipe only by its name,** endings aside, or by the name of one of its parts, and then says that only a part fits. The same name can still be another dish: when the school's dish has codes such as VEG, the answer says that the recipe may not fit them. Without a recipe of that name, your assistant gets all titles. It can offer a similar one, or make up a recipe from the kitchen's ingredients, and is told to say so.
- **The pages have mistakes:** of those we read, one list lacked its main ingredient, and two methods had steps of another recipe.
- You see one recipe at a time, whole, with its source and link. None is copied into this repository.

## Two ways to run it

Both do the same, and are free.

| | [On Cloudflare](#on-cloudflare) | [On your own computer](#on-your-own-computer) |
| --- | --- | --- |
| Works with | any assistant, also on your phone and the web | assistants on that computer |
| Works while | always | the computer is on |
| You need | a Cloudflare and a GitHub account | [Node.js](https://nodejs.org) 22.19 or newer |

## On Cloudflare

You need a free [Cloudflare](https://dash.cloudflare.com/sign-up) account and a free [GitHub](https://github.com/signup) account. Cloudflare puts your own copy of this program on GitHub, and runs your server from it.

It has been tried on Cloudflare in December 2026, and worked. Not known yet: whether every kitchen's service, and every site with recipes, answers there. If one doesn't, the answer says so, and its menus or recipes work on your own computer only.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/chenhunghan/fi-school-lunch-mcp-app)

1. Press **Deploy to Cloudflare**, log in, and connect GitHub when it asks. Tick **Create private Git repository**.
2. Enter **OWNER_PIN**: a new PIN that only you know, at least 6 characters. Leave everything else as it is, and press **Deploy**.
3. Open your server's address, `https://fi-school-lunch-mcp-app.<you>.workers.dev`. It shows how to add it to your assistant.
4. On the same page, open **Settings**, then **Updates**, and follow the steps.

Never type your PIN into a chat: your server asks for it on its own page.

### Updates

Your copy looks for a new version every day, and Cloudflare then updates your server. Your PIN and assistants stay. To update at once: your copy on GitHub, then *Actions* → **Update fi-school-lunch-mcp-app** → *Run workflow*.

Whoever controls this repository can then change what your server does. Turn updates on only if you trust that. Without them your server stays as it is, also when a kitchen changes its pages and it stops working.

### Removing it

1. In Cloudflare, open the Worker's **Bindings**, and note the name of the KV namespace behind `OAUTH_KV`. It holds which assistants are connected.
2. Delete the Worker, and then that namespace, under **Storage & databases → KV**: it isn't deleted with the Worker.
3. Delete your copy on GitHub.

## On your own computer

For assistants that run on that computer, such as Claude Code and Claude Desktop. It isn't on npm, so you build it yourself, with [Git](https://git-scm.com) and Node.js:

```sh
git clone https://github.com/chenhunghan/fi-school-lunch-mcp-app.git
cd fi-school-lunch-mcp-app
npm ci && npm run build:local
```

For Claude Code, then run this in the same folder:

```sh
claude mcp add --scope user lunch -- node "$PWD/dist/index.js"
```

For another assistant, add a local (stdio) MCP server there, with the command `node` and the full path of `dist/index.js`.

**To update,** run `git pull && npm ci && npm run build:local` in the folder, and restart your assistant.

**To delete it,** run `node dist/index.js reset` in the folder, which deletes what it kept. Then remove the server from your assistant, and delete the folder.

## A server for everybody

The code also has a public server, which anyone can use without a PIN. Your own copy isn't one, and no setting makes it one. What's different there:

- There's nothing to sign in to and nothing to set.
- Everybody shares its limits, so in a busy hour a menu that nobody has asked for yet may have to wait.
- Its recipes are only Palvelukeskus Helsinki's own, whose licence lets everyone pass them on.
- It says how old a menu can be, and not when it was read: that would show when somebody else had asked about the school.
- What it keeps isn't encrypted. It doesn't keep who asks: [SECURITY.md](SECURITY.md#the-public-server).

How to run one is in [wrangler.public.jsonc](wrangler.public.jsonc).

## Who learns what

- **The kitchen's service learns which school** and which days somebody asks about, and nothing about who asks or why.
- **A site with recipes learns** that somebody reads its list or one of its recipes, and not which school or child.
- **The server doesn't remember your school or your child's diet.** Your assistant does. Menus that it read are kept for a few hours, which groups of pupils a school has for about a week, and recipes for up to 60 days, on Cloudflare encrypted. There's no log.
- **The server does nothing by itself.** It asks only when your assistant does, and that can be a routine you've set up.
- **The company behind your assistant sees everything** you ask and the answers.

Details: [SECURITY.md](SECURITY.md).

## When something is wrong

- **"NOT ALL"**: a kitchen didn't answer, or a part of its data couldn't be read. The rest is there. Ask again in a few minutes.
- **It asks which school**, though you gave a name: several schools or buildings fit it. Your assistant can remember the one you choose.
- **A school isn't found**: try only the beginning of its name. Another kitchen may cook there.
- **It's on the menu, but something else was served**: kitchens change plans. This shows what they published, up to 3 hours old.
- **You forgot your PIN**: in Cloudflare, open your Worker, then *Settings* → *Variables and Secrets*, and change `OWNER_PIN`.

## Development

```sh
npm ci
npx playwright install chromium
npm run check && npm run lint && npm test
npm run dev                    # the Worker on this computer; put OWNER_PIN in .dev.vars first
```

The tests never reach the real services: [test/emulator](test/emulator) imitates them, with invented dishes and recipes. [AGENTS.md](AGENTS.md) says how the program is built, and [docs/sources.md](docs/sources.md) what was seen of each kitchen's service.

## Licence

The program: [MIT](LICENSE). The menus belong to the kitchens. We found no licence for them, and no terms that forbid reading them like this. The recipes belong to whoever published them, and not every page states a licence (see [above](#recipes-for-home)). The program reads the addresses that the kitchens' own public pages use, when an assistant asks, a few requests at a time, and says where a menu or recipe is from. Those addresses can change without notice. Whether you want to use it is your decision.
