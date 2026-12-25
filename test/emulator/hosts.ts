/** The kitchens' services and the pages with recipes, imitated. Each request is led here under the name it asked for. */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { type Card, espooPage, helsinkiPage, KAAREA_POSTS, kaareaList, NUORTEN_POSTS, nuortenList, SECTIONS } from "./recipes.ts";
import { addDays, dateOf, type Day, weekday } from "../../src/when.ts";
import { aromiIngredients, aromiLegend, aromiMenu, type CityId, cooked, dinerGroups, FOODS, type Food, type Language, mealdooDay, type Meals, PALMIA_SCHOOLS, palmiaList, palmiaPage, pageInfo, type PalmiaSchool, type Restaurant, restaurants } from "./kitchens.ts";

export const HELSINKI = "aromi.hel.fi";
export const CGI = "aromimenu.cgisaas.fi";
export const PALMIA = "www.palmia.fi";
export const MEALDOO = "api.fi.poweresta.com";
export const PALVELUKESKUS = "palvelukeskus.hel.fi";
export const KAAREA = "kaarea.fi";
export const NUORTEN = "nuorten.hel.fi";
export const ESPOO = "www.espoo.fi";
export const COOKBOOKS = [PALVELUKESKUS, KAAREA, NUORTEN, ESPOO];
const BASES: Record<string, CityId> = { [`${HELSINKI}/AromieMenus/PALKE`]: "helsinki", [`${CGI}/EspooAromieMenus/ESPOO`]: "espoo", [`${CGI}/VantaaAromieMenus/Vantti`]: "vantaa" };

export interface Heard {
  method: string;
  host: string;
  path: string;
  headers: IncomingMessage["headers"];
  body: string;
}
export interface Instead {
  status?: number;
  headers?: Record<string, string>;
  body?: string;
}
type Other = Instead | "hang up" | undefined;
const json = (value: unknown): Instead => ({ headers: { "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify(value) });

export class FakeHosts {
  heard: Heard[] = [];
  restaurants: Record<CityId, Restaurant[]> = restaurants();
  palmia: PalmiaSchool[] = PALMIA_SCHOOLS;
  /** What's on the pages with recipes: Helsinki's one page, and the others' posts by their path */
  helsinki = helsinkiPage(SECTIONS);
  posts: Record<string, Record<string, Card>> = { [KAAREA]: { ...KAAREA_POSTS }, [NUORTEN]: { ...NUORTEN_POSTS } };
  espoo = espooPage();
  /** Types of restaurants, when a city names them in another way */
  types: Partial<Record<CityId, string[]>> = {};
  /** What's cooked: undefined where nothing is published */
  cooked: (day: Day, where: string, group: string) => Meals | undefined = cooked;
  /** Another answer than the usual, for the tests of what goes wrong */
  instead: (heard: Heard) => Other | Promise<Other> = () => undefined;
  now: () => number;
  private server: Server | undefined;
  url = "";

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  /** What it was asked, in order: "espoo menus" */
  get asked(): string[] {
    return this.heard.map(({ host, path }) => {
      const what = /GetPageInfo/.test(path) ? "list" : /DinerGroups/.test(path) ? "groups" : /RestaurantMeals/.test(path) ? "menus" : /Legends/.test(path) ? "codes" : /Nutrients/.test(path) ? "ingredients" : "";
      if (host === PALMIA) return path.endsWith("/restaurants") ? "palmia list" : "palmia school";
      if (host === MEALDOO) return "kauniainen";
      if (COOKBOOKS.includes(host)) return `${host} ${/reseptit\/?$/.test(path) ? "list" : "post"}`;
      return `${/^\/(Espoo|Vantaa)?Aromi/.exec(path)?.[1]?.toLowerCase() ?? "helsinki"} ${what}`;
    });
  }

  async start(): Promise<this> {
    this.server = createServer(this.handle).listen(0, "127.0.0.1");
    await new Promise((done) => this.server!.once("listening", done));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }
  stop(): void {
    this.server?.close();
    this.server?.closeAllConnections();
  }

  handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    let sent = "";
    for await (const chunk of req) sent += String(chunk);
    const heard: Heard = { method: String(req.method), host: String(req.headers["x-meant-for"] ?? req.headers.host), path: String(req.url), headers: req.headers, body: sent };
    this.heard.push(heard);
    const other = await this.instead(heard);
    if (other === "hang up") return void req.socket.destroy();
    const { status = 200, headers = {}, body = "" } = other ?? this.usual(heard);
    // The city kitchens don't pack their answers, the others do, and they set cookies that nobody needs
    const packed = heard.host === PALMIA && /\bgzip\b/.test(String(req.headers["accept-encoding"]));
    res.writeHead(status, { ...(packed && { "Content-Encoding": "gzip" }), "Set-Cookie": "ASP.NET_SessionId=abc; path=/; HttpOnly", ...headers }).end(packed ? gzipSync(body) : body);
  };

  usual(h: Heard): Instead {
    const url = new URL(h.path, `https://${h.host}`);
    if (h.host === PALMIA && h.method === "GET") return this.fromPalmia(url);
    if (h.host === MEALDOO && h.method === "GET" && url.pathname === "/publicmenu/dates/kauniainen/koulut/" && url.searchParams.get("menu") === "koulu") return this.fromMealdoo(url);
    if (COOKBOOKS.includes(h.host)) return this.fromCookbook(h, url.pathname);
    const [, app, language, tenant, what] = /^\/(\w+)\/(FI|SV|EN)\/Default\/(\w+)\/_\/api\/([\w/]+)$/.exec(url.pathname) ?? [];
    const city = BASES[`${h.host}/${app}/${tenant}`];
    return (city && this.fromAromi(city, language!.toLowerCase() as Language, `${h.method} ${what}`, url.searchParams, h.body)) || { status: 404, body: "<!DOCTYPE html>" };
  }

  /** They answer an assistant's program like a browser, and only as a web page */
  private fromCookbook({ host, method, headers }: Heard, path: string): Instead {
    const page = (body: string): Instead => ({ headers: { "Content-Type": "text/html; charset=UTF-8" }, body });
    if (method !== "GET" || headers.accept !== "text/html") return { status: 406, body: "" };
    if (host === PALVELUKESKUS && path === "/fi/ruokapalvelut/suosikkireseptit") return page(this.helsinki);
    if (host === ESPOO && path === "/fi/tervetuloa-espoo-cateringiin/kovasti-kehuttu-espoo-cateringin-porkkanasosekeitto") return page(this.espoo);
    const posts = this.posts[host] ?? {};
    if (host === KAAREA && path === "/palvelut/ruokapalvelut/koulu-ja-paivakotiruokailu/kouluruokareseptit/") return page(kaareaList(posts));
    if (host === NUORTEN && path === "/tag/suosikkireseptit/") return page(nuortenList(posts));
    const post = posts[path];
    return post ? page(post.page) : { status: 404, body: "<!DOCTYPE html>" };
  }

  private days(from: Day, to: Day, where: string, group: string): [Day, Meals][] {
    const all: [Day, Meals][] = [];
    for (let day = from; day <= to; day = addDays(day, 1)) {
      const meals = this.cooked(day, where, group);
      if (meals) all.push([day, meals]);
    }
    return all;
  }

  private fromAromi(city: CityId, language: Language, what: string, q: URLSearchParams, body: string): Instead | undefined {
    const at = this.restaurants[city].find((r) => r.Id === (q.get("id") ?? q.get("Id")));
    // As it was seen: a list instead of one group finds nothing
    const group = (): string | undefined => {
      const sent = JSON.parse(body || "null") as { Name?: string; DinerGroupId?: string; SuitabilityDietIds?: unknown } | null;
      return !Array.isArray(sent) && sent?.DinerGroupId && Array.isArray(sent.SuitabilityDietIds) ? sent.Name : undefined;
    };
    switch (what) {
      case "GET Common/Page/GetPageInfo":
        return q.get("currentpage")?.endsWith("/_/Page/home") ? json(pageInfo(city, this.restaurants[city], this.types[city])) : undefined;
      case "GET GetRestaurantPublicDinerGroups":
        return at && json(dinerGroups(at));
      case "POST Common/Restaurant/RestaurantMeals": {
        const name = group();
        return at && name ? json(aromiMenu(city, language, this.days(q.get("StartDate")!, q.get("EndDate")!, at.UniqueCode, name))) : undefined;
      }
      case "POST Common/Restaurant/Legends":
        return body === "[null]" && q.get("orgcultureid") === `${language}00` && q.get("DietgroupId") === "diets" ? json(aromiLegend(city, language)) : undefined;
      case "POST Common/Restaurant/GetRestaurentMealNutrients": {
        const name = group();
        const day = /^(\d{4}-\d{2}-\d{2})T00:00:00\+0[23]:00$/.exec(q.get("StartDateOffset") ?? "")?.[1];
        if (!at || !name || !day || q.get("EndDateOffset") !== q.get("StartDateOffset") || q.get("orgCultureId") !== `${language}00` || q.get("showNutritional") !== "true") return undefined;
        const foods: Food[] = this.cooked(day, at.UniqueCode, name)?.[Number(q.get("mealId")?.slice(5)) - 1] ?? [];
        return json(aromiIngredients(foods, language));
      }
    }
    return undefined;
  }

  get monday(): Day {
    const today = dateOf(this.now());
    return addDays(today, -weekday(today));
  }

  private fromPalmia(url: URL): Instead {
    const modified = `${dateOf(this.now())} 02:01:01`;
    if (url.pathname === "/wp-json/aromi/v1/restaurants") return json(palmiaList(this.palmia, modified));
    const school = this.palmia.find((s) => url.pathname === `/wp-json/aromi/v1/restaurant/${s.id}`);
    if (!school) return { status: 404, body: "{}" };
    const days = school.modified ? [] : this.days(this.monday, addDays(this.monday, 13), school.id, "");
    return json([{ ...palmiaList([school], modified)[0], menu_html: palmiaPage(this.monday, days), campaign_html: "" }]);
  }

  private fromMealdoo(url: URL): Instead {
    const days = url.searchParams.get("dates")?.split(",") ?? [];
    if (!days.length || days.some((d) => d > addDays(this.monday, 13))) return { status: 400, body: "" };
    return json(days.map((d) => {
      if (d < this.monday) return { ...mealdooDay(d, undefined), data: null };
      const [first] = this.cooked(d, "kauniainen", "") ?? [];
      return mealdooDay(d, first && [first, [FOODS.beans]]);
    }));
  }
}
