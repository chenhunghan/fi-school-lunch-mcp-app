/**
 * Schools of Helsinki whose kitchen this server doesn't have, so that a question
 * for one gets a better answer than "not found". The only list that's kept by
 * hand: from hel.fi's page about school lunches, updated on 13 August 2026.
 */
import { covers } from "../schools.ts";
import type { School } from "./source.ts";

export const READ_ON = "25 December 2026";

export interface Elsewhere {
  name: string;
  /** Which of the school's buildings, where the page says it */
  building?: string;
  city: string;
  kitchen: string;
  link: string;
}

const COMPASS = "https://www.compass-group.fi/ravintolat-ja-ruokalistat/amica/kaupungit/helsinki/";
const SODEXO = "https://www.sodexo.fi/ravintolat/";
const compass = (name: string, building?: string, page = "helsingin-kaupungin-koulut"): Elsewhere => ({ name, ...(building && { building }), city: "Helsinki", kitchen: "Compass Group", link: COMPASS + page });
const sodexo = (name: string, page: string, building?: string): Elsewhere => ({ name, ...(building && { building }), city: "Helsinki", kitchen: "Sodexo", link: SODEXO + page });

export const ELSEWHERE: Elsewhere[] = [
  compass("Botby grundskola"),
  compass("Hiidenkiven peruskoulu"),
  compass("Itäkeskuksen peruskoulu"),
  compass("Keinutien ala-aste"),
  compass("Latokartanon peruskoulu"),
  compass("Maatullin peruskoulu"),
  compass("Malmin peruskoulu", "Kesälä"),
  compass("Munkkivuoren ala-aste", "Laajalahdentie"),
  compass("Myllypuron peruskoulu"),
  compass("Puistolan peruskoulu"),
  compass("Puistolanraitin ala-aste"),
  compass("Puotilan ala-aste", "Marjaniemen toimipaikka"),
  compass("Tapanilan ala-aste"),
  compass("Vartiokylän ala-aste"),
  compass("Vartiokylän ylä-aste"),
  compass("Vesalan peruskoulu", "Ruuti"),
  compass("Helsingin kielilukio", undefined, "helsingin-kielilukio/"),
  sodexo("Konepajan lukio", "helsinki/stadin-ao-tk23", "Teollisuuskatu"),
  sodexo("Konepajan aikuislukio", "helsinki/stadin-ao-tk23", "Teollisuuskatu"),
  sodexo("Stadin AO", "helsinki/stadin-ao-tk23", "Teollisuuskatu"),
  sodexo("Stadin AO", "helsinki/stadin-ao-hattulantie-2", "Hattulantie"),
  sodexo("Stadin AO", "ravintola-stadin-ao-ilkantie", "Ilkantie"),
  sodexo("Stadin AO", "helsinki/stadin-ao-kullervonkatu", "Kullervonkatu"),
  sodexo("Stadin AO", "stadin-ao-meritalo", "Meritalo"),
  sodexo("Stadin AO", "stadin-ao-nilsiankatu", "Nilsiänkatu"),
  sodexo("Stadin AO", "helsinki/stadin-ao-vilppulantie", "Vilppulantie"),
];

/** Without those that a kitchen's own list has by now: the page is older than the lists. */
export const stillElsewhere = (live: School[]): Elsewhere[] =>
  ELSEWHERE.filter((e) => {
    const isIt = covers(`${e.name} ${e.building ?? ""}`);
    return !live.some((s) => s.city === e.city && isIt(s));
  });
