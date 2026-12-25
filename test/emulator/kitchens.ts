/** Invented schools and dishes, in the shapes that the kitchens' services were seen to give on 25 December 2026. */
import { addDays, type Day, weekday } from "../../src/when.ts";

export type Language = "fi" | "sv" | "en";
export type CityId = "helsinki" | "espoo" | "vantaa";
type Diet = "lactose" | "milk" | "gluten" | "egg" | "vegetarian" | "vegan" | "pork" | "beef" | "heart";

export interface Food {
  names: Partial<Record<Language, string>> & { fi: string };
  diets: Diet[];
  ingredients?: string;
  labels?: string[];
  allergens?: string[];
}
export const FOODS = {
  lentil: { names: { fi: "Linssipata", sv: "Linsgryta", en: "Lentil stew" }, diets: ["lactose", "milk", "gluten", "egg", "vegetarian", "vegan", "pork", "beef", "heart"], ingredients: "vesi, linssi, porkkana, suola", labels: ["Kasvisruoka"] },
  fish: { names: { fi: "Kalapata", sv: "Fiskgryta", en: "Fish stew" }, diets: ["lactose", "gluten", "egg", "pork", "beef"], ingredients: "vesi, KALA (lohi), peruna, KERMA (MAITO)", labels: ["Sisältää kalaa, saattaa sisältää ruotoja"], allergens: ["Kalat", "Maito"] },
  rice: { names: { fi: "Riisi", sv: "Ris", en: "Rice" }, diets: ["lactose", "milk", "gluten", "egg", "vegetarian", "vegan", "pork", "beef"], ingredients: "vesi, riisi" },
  // The kitchen leaves out that there's no pork and no beef in it
  ketchup: { names: { fi: "Ketsuppi ", sv: "Ketchup", en: "Ketchup" }, diets: ["lactose", "milk", "gluten", "egg"], ingredients: "tomaatti, sokeri" },
  salad: { names: { fi: "Salaatti", sv: "Sallad", en: "Salad" }, diets: [] },
  beans: { names: { fi: "Papusalaatti", sv: "Bönsallad" }, diets: ["gluten", "vegan"], ingredients: "papu, majoneesi (MUNA)", allergens: ["Munat", "Saattaa sisältää: Seesaminsiemenet"] },
} satisfies Record<string, Food>;

/** What each kitchen calls a diet, in each language: code and meaning, as their own legends say it */
type Codes = Partial<Record<Diet, Record<Language, readonly [code: string, meaning: string]>>>;
const same = (code: string, fi: string, sv: string, en: string) => ({ fi: [code, fi], sv: [code, sv], en: [code, en] }) as const;
export const CODES: Record<CityId, Codes> = {
  helsinki: {
    heart: same("♥", "Parempi valinta", "Hjärtmärket - bättre val", "Heart Symbol - a better choice"),
    lactose: same("L", "Laktoositon", "Laktosfri", "Lactose free"),
    milk: same("M", "Maidoton", "Mjölkfri", "Milk free"),
    gluten: same("G", "Gluteeniton", "Glutenfri", "Gluten free"),
    beef: { fi: ["N", "Naudanlihaton"], sv: ["N", "Innehåller inte nötkött"], en: ["B", "Beef free"] },
    pork: { fi: ["S", "Sianlihaton"], sv: ["S", "Innehåller inte svinkött"], en: ["P", "Pork free"] },
    egg: { fi: ["K", "Kananmunaton"], sv: ["Ä", "Innehåller inte ägg"], en: ["E", "Egg free"] },
    vegan: same("Veg", "Vegaaninen", "Vegandiet", "Vegan diet"),
  },
  espoo: {
    lactose: same("L", "Laktoositon", "Laktosfri", "Lactose free"),
    milk: { fi: ["M", "Maidoton"], sv: ["M", "Mjölkfri"], en: ["DAIRY FREE", "Dairy free"] },
    gluten: same("G", "Gluteeniton", "Glutenfri", "Gluten free"),
    egg: { fi: ["MU", "Kananmunaton"], sv: ["ÄGGFRI", "Äggfri"], en: ["EGG FREE", "Egg free"] },
    vegetarian: { fi: ["K", "Kasvis (lakto-ovo)"], sv: ["VEGETARISK", "Vegetarisk (lakto-ovo)"], en: ["VEGETARIAN", "Vegetarian (lacto-ovo)"] },
    vegan: { fi: ["VEGA", "Vegaani"], sv: ["VEGAN", "Vegan"], en: ["VEGAN", "Vegan"] },
  },
  vantaa: {
    vegan: same("VEG", "Vegaani", "Vegan", "Vegan"),
    milk: same("M", "Maidoton", "Mjölkallergi", "Milk allergy"),
    egg: same("KM", "Kananmunaton", "Äggallergi", "Egg allergy"),
    gluten: same("G", "Gluteeniton", "Glutenfri", "Gluten free"),
    pork: same("S", "Sianlihaton", "Fläskfri", "No pork meat"),
    lactose: same("L", "Laktoositon", "Laktosfri", "Lactose free"),
  },
};
const PALMIA: Codes = {
  lactose: same("L", "Laktoositon", "Laktosfri", "Lactose free"),
  milk: same("M", "Maidoton", "Mjölkallergi", "Milk allergy"),
  gluten: same("G", "Gluteeniton", "Glutenfri", "Gluten free"),
  egg: same("K", "Kananmunaton", "Äggallergi", "Egg allergy"),
  pork: same("S", "Sianlihaton", "Fläskfri", "NO-PORK"),
  vegan: same("VEG", "Vegaani", "Vegan", "Vegan"),
};
const WORDS: Partial<Record<Diet, { fi: [string, string]; sv: string }>> = {
  gluten: { fi: ["Gluteeniton", "G"], sv: "Glutenfri" },
  egg: { fi: ["Kananmunaton", "KM"], sv: "Utan ägg" },
  lactose: { fi: ["Laktoositon", "L"], sv: "Laktosfri" },
  milk: { fi: ["Maidoton", "M"], sv: "Mjölkfri" },
  vegan: { fi: ["Vegaaninen", "Veg"], sv: "Vegan" },
};

export type Meals = Food[][];
/** What's cooked on a day of the week. Two lines, the first without meat or fish */
export function cooked(day: Day): Meals | undefined {
  const { lentil, fish, rice, ketchup, salad } = FOODS;
  return [
    [[lentil, rice], [fish, rice]],
    [[lentil, ketchup], [fish, ketchup]],
    [[lentil, salad], [fish, salad]],
    [[lentil, rice, salad], [fish, rice, salad]],
    [[lentil, ketchup, salad], [fish, ketchup, salad]],
  ][weekday(day)];
}

// Aromi

export interface Restaurant {
  Id: string;
  UniqueCode: string;
  Name: string;
  type: string;
  /** Names of its groups */
  groups: string[];
}
const TYPES: Record<CityId, string[]> = {
  helsinki: ["Kouluravintolat", "Päiväkotien ruokalistat"],
  espoo: ["Koulut", "Päiväkodit"],
  vantaa: ["Päiväkodit", "Alakoulut", "Yläkoulut", "Lukiot", "Toisen asteen oppilaitokset"],
};
export const MEAL_NAMES: Record<CityId, Record<Language, [string, string]>> = {
  helsinki: { fi: ["Lounas", "Lounas."], sv: ["Lunch", "Lunch"], en: ["Lunch", "Lunch"] },
  espoo: { fi: ["Koululounas 1", "Koululounas 2"], sv: ["Skola lunch 1", "Skola lunch 2"], en: ["School lunch 1", "School lunch 2"] },
  vantaa: { fi: ["Kasvislounas", "Lounas"], sv: ["Vegetarisk lunch", "Lunch"], en: ["Vegetarian lunch", "Lunch"] },
};
const guid = (n: number, of: string): string => `${String(n).padStart(8, "0")}-0000-4000-8000-${Buffer.from(of).toString("hex").padStart(12, "0").slice(-12)}`;

/** Schools' own names are public. What they eat here is invented */
export function restaurants(): Record<CityId, Restaurant[]> {
  const make = (city: CityId, all: [code: string, name: string, type: string, groups?: string[]][]) => all.map(([UniqueCode, Name, type, groups = ["Ala-Aste"]], i) => ({ Id: guid(i + 1, city), UniqueCode, Name, type, groups }));
  return {
    helsinki: make("helsinki", [
      ["Esim001", "Esimerkin peruskoulu", "Kouluravintolat"],
      ["Esim002", "Ressun lukio", "Kouluravintolat"],
      ["Esim003", "Ressun peruskoulu", "Kouluravintolat"],
      ["Esim004", "Ressun peruskoulun ja lukion lisätilat R23", "Kouluravintolat"],
      ["Esim005", "Munkkiniemen ala-aste", "Kouluravintolat"],
      ["Esim006", "Hoplaxskolan Kårböle enheten", "Kouluravintolat"],
      ["Esim007", "Malmin peruskoulu, Pohjola", "Kouluravintolat"],
      ["Esim008", "Mallikylän päiväkoti", "Päiväkotien ruokalistat"],
    ]),
    espoo: make("espoo", [
      ["Mallikoulujalukio", "Mallikylän koulu ja lukio ", "Koulut", ["Ylakoulu", "Lukio"]],
      ["Keksittykoulu", "Keksityn koulu", "Koulut"],
      ["Mattlidensskola", "Mattlidens skola", "Koulut"],
      ["Mallipk", "Mallikylän päiväkoti", "Päiväkodit"],
    ]),
    vantaa: make("vantaa", [
      ["EsimAKO", "Ylästön koulu", "Alakoulut", ["Alakoulu"]],
      ["EsimKO", "Ylästön koulu", "Yläkoulut", ["Yläkoulu"]],
      ["ItaHakkilaKO", "Ita-Hakkilan koulu", "Alakoulut", ["Alakoulu"]],
      ["MalliL", "Mallin lukio", "Lukiot", ["Lukio"]],
      ["MalliPK", "Mallin päiväkoti", "Päiväkodit"],
    ]),
  };
}
const CULTURES = { FI: "fi00", SV: "sv00", EN: "en00" };
export const pageInfo = (city: CityId, all: Restaurant[], types = TYPES[city]) => ({
  SystemVersion: "invented",
  OrgCultures: Object.entries(CULTURES).map(([OrgCultureCode, Id]) => ({ Id, OrgCultureCode, OrgCultureName: OrgCultureCode })),
  RestaurantTypes: types.map((Name) => ({ Id: `type ${Name}`, Name, Code: Name })),
  Restaurants: all.map(({ Id, UniqueCode, Name, type }) => ({ Id, UniqueCode, Name, NameOrUniqueCode: Name, BcRestaurantTypeId: `type ${type}`, RestaurantTypeName: null, StreetAddress: null, Town: null })),
});
export const dinerGroups = (r: Restaurant) => r.groups.map((Name, i) => ({ Id: `${r.Id}-${i}`, DinerGroupId: `diner ${Name}`, DietGroupId: "diets", Name, Code: Name, UniqueCode: Name, RestaurantId: r.Id, WeekDays: ["1", "2", "3", "4", "5"], DietType: null, SuitabilityDietIds: null }));
/** A picture as Espoo sends it with each label, large and of no use here */
const PICTURE = "iVBORw0KGgo".repeat(300);
export const aromiMenu = (city: CityId, language: Language, days: [Day, Meals][]) =>
  days.map(([day, meals]) => ({
    MenuDate: `to ${day}`,
    Date: `${day}T00:00:00`,
    DateOffset: `${day}T00:00:00+02:00`,
    IsDinerGroupAvailable: true,
    Meals: meals.map((foods, i) => ({
      MealId: `meal ${i + 1}`,
      MealName: MEAL_NAMES[city][language][i] ?? `Lounas ${i + 1}`,
      IndexNumber: i + 2,
      Dishes: foods.map((food, n) => ({
        DishId: `dish ${n}`,
        DishName: food.names[language] ?? food.names.fi,
        DishIndexNumber: 1,
        PartOfMealIndexNumber: n * 9 + 2,
        DietDetails: food.diets.flatMap((d) => CODES[city][d]?.[language][0] ?? []).join(", "),
        Diets: null,
        RecipeLabelsPicture: city === "helsinki" ? [] : (food.labels ?? []).map((FileName) => ({ PictureId: "p", FileName, Data: PICTURE })),
        ShowIngredients: true,
        LevelName: "Matala",
        GROUPNUMBER: null as number | null,
      })),
    })),
  }));
export const aromiLegend = (city: CityId, language: Language) => Object.values(CODES[city]).map((d) => ({ Code2: d[language][0], Code: `OTHER ${d[language][0]}`, Name: d[language][1], Detail: null }));
export const aromiIngredients = (foods: Food[], language: Language) => foods.map((f) => ({ Dish: f.names[language] ?? f.names.fi, IngredientName: f.ingredients ?? null, Co2Value: 0.1, Nutrients: [] }));

// Palmia

export interface PalmiaSchool {
  id: string;
  name: string;
  address: string;
  city: string;
  modified?: string;
  type?: string;
}
const uuid = (n: number) => `0000000${n}-0000-4000-8000-000000000000`;
export const PALMIA_SCHOOLS: PalmiaSchool[] = [
  { id: uuid(1), name: "Esimerkin ala-asteen koulu", address: "Mallitie 2, 00100 Helsinki", city: "Helsinki" },
  { id: uuid(2), name: "Munkkivuoren ala-asteen koulu", address: "Raumantie 2, 00350 Helsinki", city: "Helsinki" },
  { id: uuid(3), name: "Kannelmäen peruskoulu, Kannel", address: "Kanneltie 1, 00420 Helsinki", city: "Helsinki" },
  { id: uuid(4), name: "Päiväkoti Kannelmäki", address: "Kanneltie 3, 00420 Helsinki", city: "Helsinki" },
  { id: uuid(5), name: "Vanhan sivukoulu", address: "Vanhatie 1, 00930 Helsinki", city: "Helsinki", modified: "2026-03-18 02:01:02" },
  { id: uuid(6), name: "Hoplaxskolan Haga enheten", address: "Isonnevantie 22, 00320 Helsinki", city: "Helsinki" },
  { id: uuid(7), name: "Keksityn hoivakoti", address: "Mallitie 5, 02600 Espoo", city: "Espoo", type: "Hoivakohteet" },
  { id: uuid(8), name: "Keinulan koulu", address: "Keinutie 1, 11100 Riihimäki", city: "Riihimäki" },
];
export const palmiaList = (all: PalmiaSchool[], modified: string) =>
  all.map((s) => ({ restaurant_id: s.id, restaurant_type: s.type ?? "Koulut ja päiväkodit", restaurant_name: s.name, restaurant_address: s.address, restaurant_address_city: s.city, modified: s.modified ?? modified, map_link: "", restaurant_data: "" }));

const DAY_NAMES: Record<Language, string[]> = {
  fi: ["Maanantai", "Tiistai", "Keskiviikko", "Torstai", "Perjantai", "Lauantai", "Sunnuntai"],
  sv: ["Måndag", "Tisdag", "Onsdag", "Torsdag", "Fredag", "Lördag", "Söndag"],
  en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
};
const PALMIA_MEALS: Record<Language, [string, string]> = { fi: ["Kasvislounas", "Lounas"], sv: ["Vegetarisk lunch", "Lunch"], en: ["Vegetarian lunch", "Lunch"] };
const palmiaDay = (day: Day, language: Language): string => {
  const [y, m, d] = day.split("-") as [string, string, string];
  return `${DAY_NAMES[language][weekday(day)]} ${language === "en" ? `${d}/${m}/${y}` : `${Number(d)}.${Number(m)}.${y}`}`;
};
const html = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
/** With its line ends in class names, and its popups whose items lie in one another */
function palmiaMeal(name: string, foods: Food[], language: Language, id: string, button: boolean): string {
  const nameOf = (f: Food) => html(f.names[language] ?? f.names.fi);
  const codes = (f: Food) =>
    `${f.diets.includes("heart") ? `<img class="aromi-diet-icon aromi-symbol" src="https://www.palmia.fi/x.png" alt="" title="${language === "fi" ? "Sydänmerkki" : language === "sv" ? "Hjärtmärke" : "Heart symbol"}">` : ""}${f.diets.flatMap((d) => (PALMIA[d] ? [`<strong class="diet-character" title="${PALMIA[d][language][1]}">${PALMIA[d][language][0]}</strong>`] : [])).join("")}`;
  const dish = (f: Food, tag: string, more = "") => `<div class="aromi-menu-day-meal-name-list__wrapper"><div class="aromi-menu-day-meal-name__wrapper\n\t\t\t\t\t\t\taromi-menu-day-meal-name__wrapper--with-popup"><${tag} class="aromi-menu-day-meal-name">${nameOf(f)}</${tag}>${more}</div>${codes(f)}</div>`;
  const toggle = button ? `<button class="aromi-popup-toggle" data-popup-id="${id}"><img\n\t\t\t\t\t\t\t\tclass="aromi-diet-icon aromi-info-icon"\n\t\t\t\t\t\t\t\tsrc="https://www.palmia.fi/i.svg"></button>` : "";
  const [main, ...sides] = foods;
  const items = foods.map((f, i) => `<div class="aromi-popup-item"><div class="aromi-menu-day-meal-name__wrapper"><${i ? "span" : "strong"} class="aromi-popup-meal-name">${nameOf(f)}</${i ? "span" : "strong"}></div>${codes(f)}`).join("");
  const nutrition = `<div class="aromi-popup-columns-left"><p class="aromi-popup-nutrition">Ravintoarvot / 100 g</p><table class="aromi-popup-nutrition-table"><tr><td class="aromi-popup-nutrition-name">Energia, kcal</td><td class="aromi-popup-nutrition-value" title="38.7 kcal">38,7 kcal</td></tr></table></div>`;
  const parts = foods.map((f) => `<h4 class="aromi-popup-meal-name">${nameOf(f)}</h4><div class="aromi-popup-columns"><div class="aromi-popup-columns-right"><p>${html(f.ingredients ?? "")}</p></div>${f.ingredients ? nutrition : ""}</div></div>`).join("");
  return `<div class="aromi-menu-day-meal"><div class="aromi-menu-day-meal__container"><div class="aromi-menu-meal-category__wrapper"><span class="aromi-menu-meal-category">${name}</span></div>${main ? dish(main, "strong", toggle) : ""}<div class="aromi-menu-day-meal-sides__wrapper">${sides.map((f) => dish(f, "span")).join("")}</div></div></div><div id="${id}" class="aromi-popup"><div class="aromi-popup-topbar"><button class="aromi-popup-topbar__button aromi-popup-toggle" data-popup-id="${id}">Sulje</button></div><div class="aromi-popup-header"><div class="aromi-popup-meal"><div class="aromi-menu-day-meal__container"><div class="aromi-menu-meal-category__wrapper"><span class="aromi-menu-meal-category">${name}</span></div>${items}</div><div class="aromi-popup-body">${parts}</div></div></div>`;
}
export function palmiaPage(monday: Day, days: [Day, Meals][]): string {
  const week = (from: Day, language: Language) => days.filter(([d]) => d >= from && d < addDays(from, 7)).map(([d, meals]) => `<div class="aromi-menu-day"><h2 class="aromi-menu-day-name">${palmiaDay(d, language)}</h2><div class="aromi-menu-day-meals-wrapper">${meals.map((foods, i) => palmiaMeal(PALMIA_MEALS[language][i] ?? "Lounas", foods, language, `aromi-popup-${d}-${i}`, i > 0)).join("")}</div></div>`).join("");
  const part = (which: "this" | "next", language: Language) => {
    const found = week(which === "this" ? monday : addDays(monday, 7), language);
    return `<div class="aromi-${which}-week aromi-menu-language-${language}${which === "next" ? " hidden" : ""}">${found || (which === "next" ? "<p>Viikolla ei ole lounaslistaa.</p>" : "")}</div>`;
  };
  return `<div class="aromi-menu-week-tabs"><button class="aromi-this-week-button aromi-menu-week-tab-button active">Viikko</button></div>${(["fi", "sv", "en"] as const).map((l) => part("this", l) + part("next", l)).join("")}`;
}

// Mealdoo

export function mealdooDay(day: Day, meals: Meals | undefined) {
  const names = (f: Food) => [{ name: f.names.fi, language: "fi" }, { ...(f.names.sv && { name: f.names.sv }), language: "sv" }];
  const rows = (foods: Food[]) =>
    foods.map((f) => {
      const words = f.diets.flatMap((d) => WORDS[d] ?? []);
      return {
        names: names(f),
        diets: words.length ? [{ language: "fi", diets: words.map((w) => w.fi[0]), dietShorts: words.map((w) => w.fi[1]) }, { language: "sv", diets: words.map((w) => w.sv), dietShorts: words.map((w) => w.sv) }] : [{ language: "fi" }, { language: "sv" }],
        allergens: [{ language: "fi", ...(f.allergens && { allergens: f.allergens }) }, { language: "sv" }],
        ingredients: [{ language: "fi", ingredients: f.ingredients ?? null }, { language: "sv", ingredients: null }],
      };
    });
  const options = (meals ?? []).map((foods, i) => ({ mealOptionId: `option ${i}`, names: i ? [{ name: "Päivän salaatti", language: "fi" }, { language: "sv" }] : [{ name: "Lounas", language: "fi" }, { name: "Lunch", language: "sv" }], rows: rows(foods) }));
  return { allSuccessful: true, date: day, tenantFound: true, siteFound: true, isMenuForDate: true, data: { date: day, menuId: "m", siteId: "s", version: 1, mealOptions: options } };
}
