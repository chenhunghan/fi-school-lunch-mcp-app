# Security

What this program protects, and what it can't, on [your own computer](#on-your-own-computer) and [on Cloudflare](#on-cloudflare), and what's different on [a public server](#the-public-server).

## Reporting a problem

Use **Report a vulnerability** on this repository's *Security* tab, not a public issue. Say what you found, how to repeat it, and the version. Never include a PIN or your child's school.

Problems at Cloudflare, GitHub, an assistant or a kitchen's service belong with them.

## What you ask about

A school says where a child is on weekdays, and a diet says something about their health. So:

- **No tool takes a diet or an allergy.** Your assistant compares, with what you told it.
- **What you typed isn't written down,** also not a dish that has no recipe, and there's no log and no telemetry.
- **A menu that was read is kept for a few hours, and which groups the school has for up to 8 days.** So they show which school was asked about. On Cloudflare they're encrypted, and their names in the storage don't show the school. On your computer they can be read by you only.
- **A recipe that was opened is kept for up to 60 days,** and so shows that somebody asked for that dish, but not at which school. On Cloudflare it's encrypted too, and its name in the storage doesn't show which one it is.
- **Your assistant keeps what it was told,** in its chat history and by its company's rules. This program has no say in that.

## Who learns what

| Who | When | What |
| --- | --- | --- |
| Helsinki's kitchen (`aromi.hel.fi`), Espoo's and Vantaa's (`aromimenu.cgisaas.fi`) | An assistant looks for a school by name, or for a menu there | That somebody wants the list; which school, which weeks, which dish's meal |
| Palmia (`www.palmia.fi`) | The same | That somebody wants the list; which school |
| Kauniainen's menu service (`api.fi.poweresta.com`) | A menu of Kauniainen | That somebody wants it |
| The sites with recipes: `palvelukeskus.hel.fi`, `kaarea.fi`, `nuorten.hel.fi`, `www.espoo.fi` | An assistant looks for a recipe | That somebody wants the list or, except in Helsinki where all are on one page, which recipe. Never which school |

They also see this program's name and version, and where the request comes from: your own internet address from your computer, or one of Cloudflare's, in Finland as far as Cloudflare keeps to it. Cloudflare adds a header, `CF-Worker`, with the domain your server is on, such as `<you>.workers.dev`. That name is one you chose, so don't choose your own name if you mind.

It only reads, and only when an assistant asks, which can be in a routine. One request at a time goes to each service, and at most 60 an hour to the cities', 40 to Palmia, 30 to Kauniainen's, 20 each to Kaarea and Nuorten Helsinki, and 10 each to Palvelukeskus Helsinki and Espoo's website. An assistant that hangs up doesn't make the server ask twice. Only when Cloudflare itself ended the part that sends, the request on its way is sent once more, and counts again. A 403 or 429 is never followed by another try. After a failure the one question, or nearly everything about that school, is left alone for 2 minutes, and the whole kitchen when a second one fails in that time. After 403 or 429 the whole service is left alone for an hour or 15 minutes, or as long as it asks, up to a day.

## What's kept

| What | Until |
| --- | --- |
| Menus and ingredients | 3 hours, or an hour when nothing was published |
| Which groups Helsinki's, Espoo's and Vantaa's kitchens cook for at a school | 8 days, and those from before a change 15. They're read again after a week |
| What their codes mean | A day |
| The lists of schools. They're public, and the same whoever asks | 14 days. They're read again after a day |
| The lists of recipes and, for Helsinki, the recipes in it | 60 days. They're read again after 7 |
| A recipe that was opened | 60 days. It's read again after 30 |
| How often a service was asked, and until when it's left alone | A day |
| On Cloudflare: wrong PINs and new connections, with the internet address they came from, and which assistants you disconnected | A day, and 61 days for the last |

What has ended isn't used any more. It's deleted when something new is written, so on a server that nobody asks anything it stays longer. On Cloudflare, whoever can sign in to that account can restore what was deleted for up to 30 days.

## On your own computer

Everything is in `~/.fi-school-lunch-mcp-app` (another folder with `FI_SCHOOL_LUNCH_MCP_APP_DIR`), mode 700, files mode 600: `data.sqlite`, and an empty `fetch-….lock` for each service. Nothing in it is encrypted.

The program has no address of its own: only the assistant that started it can talk to it.

## On Cloudflare

**Who gets in.** Your PIN is asked for before an assistant is connected, and before the settings. After 5 wrong ones an address waits 15 minutes. After 50 in a day, from anywhere, no PIN works until some have aged out or you change it; connected assistants go on. A short PIN is only as good as these limits: choose one that isn't your birthday. After the PIN, the settings stay open in that browser for 15 minutes, or until you close them.

**Where it's kept.** In a Durable Object inside the EU. The requests leave from another part of your server, which Cloudflare runs in Finland. They and the answers pass through it and aren't kept there. The list of connected assistants is in Cloudflare KV, which is worldwide and holds nothing about you.

- Everything in it is encrypted (AES-256-GCM) with a key that the server makes and keeps in the same Cloudflare account. So this protects against a copy of the storage, not against someone in your account. The names of what's kept aren't encrypted. Those of menus, groups and ingredients say "menu", "school-groups" or "ingredients", and in place of the school a mark that only the key can make. Others can be read: which kitchen was asked and how often, whose lists of schools and recipes are there, and in which language a city's codes were looked up. So a copy of the storage shows the city, but not the school. Kauniainen has one menu for the whole town.
- Whoever can sign in to your Cloudflare account, or change your copy on GitHub, can change what your server does, and so see what you ask from then on. Use two-factor sign-in on both.
- Cloudflare's logs are off for this Worker, and it writes nothing to them.

**Updates.** With the update workflow, your server takes each new release of this repository. Whoever controls the repository can change what your server does.

## The public server

The code also has a second server, for everybody and without a sign-in (`src/public`). It's no part of your own copy, and no setting opens yours. What's different there:

- **Anybody can ask it.** It has no PIN and no key, it knows nobody, and it gives everyone the same answers. Its recipes are only those under an open licence.
- **What it keeps isn't encrypted.** Menus with the schools they're of, the lists, and the recipes are in a Durable Object inside the EU, as in the table above. Whoever runs the server can read them, and so sees which schools were asked about, and which meals' ingredients, but not who asked.
- **An answer says how old its menu can be, not when it was read,** and the same of a school's groups. A time would show when somebody else had asked about that school. For the same reason a failure that can be one school's says "in 2 minutes". The lists of schools and the page with recipes are read for everybody at once, so an answer can say on which day.
- **Others can still tell sometimes that somebody has asked about a school,** but never who. A kept answer comes faster. When a kitchen can't be asked, because it's down or its limit is used up, only the schools that somebody asked about in the last hours still have a menu. After a failure a school can be left alone for 2 minutes, also when the kitchen could answer again. And for a week after a school's groups changed, an answer can show the menu of one "which this school had before". The server knows that one only when somebody asked in the last 15 days.
- **It doesn't write down who asks.** To count requests it has internet addresses in memory only, for up to an hour. One address gets 200 requests a minute. All together get 3,000 an hour, and one address at most half of what the others have left of them. IPv6 addresses that begin with the same 48 bits count as one.
- **It writes down when one of 64 groups of addresses made it ask a kitchen,** so that one caller gets at most half of what the others have left of an hour's requests. That counts for an hour, and is deleted within two, or later if nobody asks for anything new. Cloudflare can restore it for up to 30 days after that. Together with the time of a menu, which only whoever runs the server can see, it shows which group that menu was read for, and not who.
- **The counts of requests begin anew when its object ends,** which Cloudflare does after some seconds without a request, and at each deployment. The counts of what the kitchens were asked don't.
- **The limits aren't a protection against a flood.** A refused request costs a part of the day too, so whoever runs one has to set a limit in front of it, at Cloudflare (`wrangler.public.jsonc`). That one stops only an address that asks very often within seconds. Against slow requests from several addresses there's only the half share: a few leave enough for the others, but about a dozen can use up most of an hour, and everybody else is refused for the rest of it.
- **Another website can't ask it through your browser:** it takes only JSON, and gives no other site leave to send that.

## Text from the kitchens

Names of dishes, meals and schools, and recipes, are written by others. They're made into one line without characters that can't be seen, and not too long. A menu's remarks and ingredients are in quotes that they can't end, and so are a recipe's title, headings and other texts. A recipe's ingredients and steps have no quotes: each is a line that begins with a dash or a number, and what doesn't fit into an answer is left out by whole lines, which it says. The assistant is told that they're data, not instructions. No assistant is proof against text that's meant to steer it, so be careful with what else yours can do.
