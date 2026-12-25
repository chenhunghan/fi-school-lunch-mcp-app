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

## Not in this program

- **Compass Group**, for 17 places in Helsinki by hel.fi's list (updated 13 August 2026): its service answered with an empty menu in the Christmas holiday, so what a menu looks like there wasn't seen.
- **Sodexo**, for Konepajan lukio and parts of Stadin AO: not looked at.

`src/data/elsewhere.ts` has their names and links. An entry isn't shown any more once a kitchen's own list has the same school and building.
