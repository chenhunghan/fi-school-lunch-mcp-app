# The kitchens' services

What was seen of each on 25 December 2026, with an honest `User-Agent`, without signing in and without cookies. None of them is documented: these are the addresses that the kitchens' own public pages use.

## Aromi: Helsinki, Espoo and Vantaa

| City | Base |
| --- | --- |
| Helsinki | `https://aromi.hel.fi/AromieMenus/{L}/Default/PALKE/_` |
| Espoo | `https://aromimenu.cgisaas.fi/EspooAromieMenus/{L}/Default/ESPOO/_` |
| Vantaa | `https://aromimenu.cgisaas.fi/VantaaAromieMenus/{L}/Default/Vantti/_` |

`{L}` is `FI`, `SV` or `EN`. Names, codes and their meanings follow it. The page for people is the base with `/Page/home`. Neither host has a robots.txt (404).

| What | Request |
| --- | --- |
| Places | `GET api/Common/Page/GetPageInfo?currentpage=<path of the page>` |
| Groups of a place | `GET api/GetRestaurantPublicDinerGroups?id=&startDate=&endDate=` |
| Menus | `POST api/Common/Restaurant/RestaurantMeals?Id=&StartDate=&EndDate=`, one group as it came, with `SuitabilityDietIds: []` |
| What codes mean | `POST api/Common/Restaurant/Legends?orgcultureid=&DietgroupId=`, body `[null]` |
| Ingredients of a meal | `POST api/Common/Restaurant/GetRestaurentMealNutrients` (spelled so) `?Id=&StartDateOffset=&EndDateOffset=&orgCultureId=&showNutritional=true&mealId=`, the group again |

- Schools are the places whose type is `Kouluravintolat` (Helsinki), `Koulut` (Espoo), or `Alakoulut`, `Yläkoulut`, `Lukiot` and `Toisen asteen oppilaitokset` (Vantaa). A school with several buildings is several places. The fields for an address are empty.
- A day without a menu isn't in the answer, with nothing about why. 28 days were asked for: the last with a menu was 15 January, three weeks ahead, in all three cities.
- Codes differ. Egg-free is K, Ä or E in Helsinki's three languages, MU in Espoo, KM in Vantaa. K is vegetarian in Espoo. In Vantaa's Swedish and English a code's meaning is worded "Egg allergy".
- Codes can be left out: some sides are marked for less than what's in them suggests.
- Espoo sends a picture with each label, three quarters of the answer. It isn't kept.
- Not seen, but handled: no groups at all (then nothing is published), and groups with one name or with different `DietGroupId`s.
- A school's groups are kept for up to a week, and read again on a weekday of the school's own. They're also read again, when they're over 3 hours old, before a weekday that somebody asks about is called empty for one of them, and after an error for one of them. So a group that's gone, or has another id in a new term, costs one more request, and the answer is right. Two changes can't be seen that way, for a week at most. The only sign of them is an answer's last line, which says on which day the groups were read when that's more than a day ago, and in the public server always that they can be up to a week old:
  - **A new group beside the old ones.** A parent whose child is in it sees the other groups' menu, without a word about another group, and no group's name when there was only one before.
  - **A group that the school no longer has, and whose menu the service still gives.** A parent sees that menu. It isn't known whether the service does that.
- When the groups can't be read again on the school's weekday, the last ones are used for that day too, and the answer begins with when they're from, or in the public server with how old they can be.
- A guess: before a new term the service can already name the new group, whose menu begins later, while the old one's goes on for some days. So for a week after a change, the groups before are asked about too, when none of the new ones has anything for a day. What they have is shown as the menu of a group that the school had before, and the answer says that the new one has nothing for that day, and a failure for them is named first, like any other.
- Not known: what the service answers for a group that's gone, nothing or an error. Both are handled. Silence isn't: that school's menu would then be missing until its weekday.
- A group's name can be wrong for the school, so it's only said when a school has several.
- Helsinki calls both lunches "Lounas".

## Palmia

- `GET https://www.palmia.fi/wp-json/aromi/v1/restaurants`: all its places, 157 KB. Schools share the type `Koulut ja päiväkodit` with day care, which is told apart by its name.
- `GET …/restaurant/<uuid>`: one place, 350 to 390 KB, nearly all of it HTML: this week and next week in three languages, with codes, their meanings and ingredients.
- `modified` is last night's for places that are still served. A few are months old: those have ended.
- The HTML closes elements that it never opened, so it's read as a row of tags. A window with ingredients follows each meal.

## Mealdoo: Kauniainen

- `GET https://api.fi.poweresta.com/publicmenu/dates/kauniainen/koulut/?menu=koulu&dates=<day>,<day>…`: one menu for all schools. The schools aren't named there; the names by which this program finds them are the city's own schools'.
- A day without a menu has an empty list. By the notes that this program was started from, a day that's over has `data: null`; that wasn't seen. For any other day, `null`, or `false` in `allSuccessful`, `tenantFound` or `siteFound`, is taken for a failure. Only `true` was seen.
- One day after next Sunday, and the whole answer is a 400 without a text.
- Diets come as whole words, in Finnish and Swedish. English isn't there.
- The data can disagree with itself: a salad marked vegan had egg among its allergens.

## Recipes

Four sites with home-size recipes, all plain web pages without a schema.org `Recipe`, read on 25 December 2026 with the honest `User-Agent` and `Accept: */*`. All answered 200. **Not seen:** what they answer to `Accept: text/html`, which the program sends, and whether they answer Cloudflare. A guess: that the addresses, and the ids on Helsinki's page, stay.

| Id | Page | Limit an hour |
| --- | --- | --- |
| `hel` | `https://palvelukeskus.hel.fi/fi/ruokapalvelut/suosikkireseptit`, all recipes in one page of 318 KB | 10 |
| `kaarea` | `https://kaarea.fi/palvelut/ruokapalvelut/koulu-ja-paivakotiruokailu/kouluruokareseptit/`, links to posts of 57 to 60 KB | 20 |
| `nuorten` | `https://nuorten.hel.fi/tag/suosikkireseptit/`, links to posts of 48 to 51 KB, from 2020 and 2021 | 20 |
| `espoo` | one recipe, its address in the code: there's no list | 10 |

- **Helsinki:** 41 recipes with 48 lists of ingredients, each with a method. A recipe is an accordion item. Its title is the `h3` with class `accordion-item__header`, whose `id` is the link to it, and a button of class `accordion-item__button--close` ends it. An `h2` outside the items is a section, some for older people's homes and not for schools. Inside, "Resepti (…)" says how many it's for, and any other heading begins a part.
- **Kaarea:** 7 posts. The recipe begins at the first `h2`, and the line after it says how many it's for ("3 litraa" too). Ingredients can come without a heading, and then an `ol` is the method. Headings such as "Vaihe 1" are within both lists.
- **Nuorten Helsinki:** 7 posts. The title in the list can be a headline. An `h2` is a part. Two lists of ingredients have no heading: a paragraph of ten lines or of four, right after the part's name.
- **Headings** are told by their words, whatever the element: a plain `p` as often as an `h3`. In four of Helsinki's recipes an ingredient stands in a `p` within or after the `ul`, so every line until the next heading counts, and none is split at a comma.
- The ids on Helsinki's page were all different. Two alike would get numbers. An item without its closing button, a list or post without its closing `article` or `main`, or a letter that got lost (U+FFFD) is a failure.
- **How many it's for** is missing in 18 of Helsinki's 41. One section says it for all its recipes in its introduction.
- **Mistakes on the pages:** a list of ingredients without its chicken, and two methods with steps of another recipe.
- **Licences:** Helsinki's site says that its texts are under CC BY 4.0, and that pictures may not be used. Kaarea has "© Copyright Kaarea Oy" and no licence. None was found on the pages of Nuorten Helsinki and Espoo. Pictures and captions are left out everywhere.
- **Few dishes have one:** of 84 main dishes in menus of 7 to 15 January 2027, 4 had a recipe of the same name, endings aside, and 10 more a similar one by our judgement. A looser rule for names gave 35 more pairs, 28 of them wrong, some with meat for a vegan dish.

## Not in this program

- **Compass Group**, for 17 places in Helsinki by hel.fi's list (updated 13 August 2026): its service answered with an empty menu in the Christmas holiday, so what a menu looks like there wasn't seen.
- **Sodexo**, for Konepajan lukio and parts of Stadin AO: not looked at.

`src/data/elsewhere.ts` has their names and links. An entry isn't shown any more once a kitchen's own list has the same school and building.

## What a busy day asks

The limits in `src/data/gate.ts` were set for one family. The public server (`src/public`) has the same ones for everybody, because what one person asked for is there for the next one for 3 hours. This is an estimate, with the schools as counted on 25 December 2026. Nothing of it has been measured at the real services.

A school's menu is one request every 3 hours at most. At Aromi its groups are one more, once a week. The lists of schools and what the codes mean add a few a day.

| Service | Schools | If all of them are asked about in all hours | Limit an hour | So many new schools fit into an hour |
| --- | --- | --- | --- | --- |
| Helsinki | 119 | 41 an hour | 60 | 30, or 60 whose groups are known |
| Espoo and Vantaa | 76 + 66 | 49 an hour | 60 | the same |
| Palmia | about 98 | 33 an hour | 40 | 40 |
| Kauniainen | one menu | 1 an hour | 30 | all |
| Palvelukeskus Helsinki | one page | 1 a week | 10 | all |

- Spread over the day, all of it fits. The evening before a school day is the likely peak, and there 30 new schools an hour can be too few for Helsinki, and for Espoo and Vantaa. Then the answer says when to ask again.
- One caller gets half of what the others have left: of 60 the first gets 30, the next 15, then 8. Some assistants' companies send everybody's requests from few addresses, so they meet this first. 40 families behind one address, each with another school, tried with the imitated services on 27 December 2026:

  | | All 40 in Helsinki | In all towns |
  | --- | --- | --- |
  | The very first time | 14 get their menu, 29 an hour later, all after two | 37, and all an hour later |
  | Later on that day | 30 | all |
  | At the same time every day after that | 22 to 27, by which schools they are, and all an hour later | all |

- In holidays, and for days that aren't published yet, each menu costs two requests again: the groups are read before a day is called empty. In the week after they've changed it's three.
- The groups have a weekday for each school, by its id, so about a fifth is read on each. A week from when they were read, a little shorter or longer by school, was simulated and ends badly: whatever ends at the weekend is read when people ask again, and stays there. After some weeks half of the schools or more are read in one hour of Sunday evening or Monday morning, and with their own weekdays 22 in 100.
- The limits stay as they are until one is seen to be full. The next step then is to keep menus for 6 hours in the public server. Only then a higher limit for Espoo and Vantaa, whose service answers for two cities: 90 an hour, which is one request in 40 seconds.
