/** Pages with recipes, in the shapes that were seen. Every dish, amount and step is invented. */

const p = (...lines: string[]) => `<p class="wp-block-paragraph">${lines.join("<br>\n")}</p>`;
const ul = (...items: string[]) => `<ul class="wp-block-list">\n${items.map((i) => `<li>${i}</li>`).join("\n")}\n</ul>`;
const ol = (...items: string[]) => ul(...items).replace("<ul", "<ol").replace("</ul>", "</ol>");
const h = (n: number, text: string, more = "") => `<h${n}${more}>${text}</h${n}>`;
export const html = { p, ul, ol, h };

export interface Item {
  id: string;
  title: string;
  inner: string;
}
export interface Section {
  title: string;
  intro?: string;
  items: Item[];
}
const inner = (content: string) => `<div class="component"><div class="component__container"><div class="component__content">${content}</div></div></div>`;
const caption = `<figure class="image "><picture><source srcset="/a.jpg 1x"/><img src="/a.jpg" alt="Kuva"/></picture><figcaption class="image__caption">Kuva: <span>Kuvan tekijä</span></figcaption></figure>`;
const closing = (title: string) => `<button type="button" class="accordion-item__button accordion-item__button--close" aria-controls="c"><span class="is-hidden">Sulje alue: ${title}</span><span>Sulje</span></button>`;
const item = ({ id, title, inner: content }: Item) => `<div class="accordion__wrapper"><div><h3 class="accordion-item__header" id="${id}">
  <button type="button" class="accordion-item__button accordion-item__button--toggle"><span>${title}</span></button></h3>
  <div class="accordion-item__content"><div class="accordion-item__content__inner">${inner(content)}${inner(caption)}</div>${closing(title)}</div></div></div>`;
const section = ({ title, intro = "", items }: Section) => `<div class="component"><h2 class="component__title" id="${title.toLowerCase()}">${title}</h2>
  <div class="component__description"><p>${intro}<br>&nbsp;</p></div><button type="button" class="accordion-item__button"><span>Avaa kaikki</span></button>${items.map(item).join("\n")}</div>`;

export const helsinkiPage = (sections: Section[]): string => `<!DOCTYPE html><html><head><title>Suosikkireseptit</title><script>var a = "<p>no text</p>";</script></head><body><main><h2>Huomio</h2>
<article class="node--type-page">${sections.map(section).join("\n")}<p class="content-updated-date">Päivitetty: <time>1.1.2027</time></p></article>
<h2 class="component__title">Sinua voisi kiinnostaa</h2><p>Muuta</p></main></body></html>`;

export const SECTIONS: Section[] = [
  {
    title: "Merten viikko",
    intro: "Viikolla syödään kalaa.",
    items: [
      { id: "kalapata", title: "Kalapata", inner: h(2, "Resepti (n. 10 annosta)", ' class="component__title" id="resepti"') + h(3, "Tarvitset:", ' id="tarvitset"') + ul("1 kg kalaa", "1,5 dl vettä", "2 lehteä, esim. tilliä tai persiljaa") + h(3, "Toimi näin:") + "<p>Keitä vesi.</p><p>Lisää kala.</p><p>&nbsp;</p>" },
      { id: "lanttupihvi-ja-pilvikastike--4-hengelle-", title: "Lanttupihvi ja pilvikastike (4 hengelle)", inner: h(4, "<span>Tarvitset&nbsp;</span>") + "<p>3 lanttua</p><p>1 muna</p><p>öljyä</p>" + h(4, "Toimi näin") + "<p>Raasta lantut.</p>" + h(3, "Pilvikastike") + "<p><strong>Tarvitset:&nbsp;&nbsp;</strong></p>" + ul("2 dl kermaa", "<p>&frac12; tl suolaa</p><p>&nbsp;</p>") + "<p>1 rkl sokeria</p><p>Toimi näin:</p>" + ul("Vatkaa kerma.", "Mausta.") + "<p>Tarjoa heti.</p>" },
      { id: "marjahyve", title: "Marjahyve", inner: "<p>Tarvitset näitä:</p><p>2 dl marjoja<br>1 dl kauraa<br />3 rkl hunajaa</p><p>Toimi näin:</p><p>Sekoita kaikki.<br><br>Jäähdytä.</p>" },
    ],
  },
  {
    title: "Vuoren maut",
    intro: "Skaalasimme nämä 10 hengelle.<br><br>Kokeile kotona!",
    items: [
      { id: "broileripata", title: "Broileripata", inner: h(4, "Tarvitset:") + "<ul><li>1 broileri</li></ul><p>1 sipuli</p><ul><li>2 dl riisiä</li></ul>" + h(4, "Toimi näin:") + "<p>Hauduta.</p>" },
      { id: "nauriskeitto", title: "Nauriskeitto", inner: h(2, "Resepti (6 annosta)") + "<p>Keitä ensin liemi.</p>" + h(3, "Tarvitset") + ul("3 naurista", "1 l lientä") + h(3, "Toimi näin") + "<p>Keitä nauriit.</p>" },
    ],
  },
];

/** A post, and its title in the list */
export interface Card {
  title: string;
  page: string;
}
const around = (tag: string, content: string) => `<!DOCTYPE html><html><head><style>p > a { color: red }</style></head><body><header><h2>Valikko</h2></header>${tag === "main" ? "" : ""}<${tag} class="[&>p]:mb-4 post"><!-- <h2>Vanha resepti</h2><p>Tarvitset</p> -->${content}</${tag}><footer><p>Yhteystiedot</p></footer></body></html>`;
export const kaareaPost = (content: string): string => around("article", `<nav><ul><li><a href="https://kaarea.fi/">Etusivu</a></li></ul></nav>1.2.2023<h1>Otsikko</h1><p>Koulujen suosikki 7 ruokailijalle.</p>${content}`);
export const nuortenPost = (content: string): string => around("main", `<ul class="breadcrumb-list"><li>Nuorten Helsinki</li></ul><h1    class="page-heading"\n>Otsikko</h1><p>Johdanto</p><blockquote><p>Hyvää!</p></blockquote>${content}`);

export const KAAREA_POSTS: Record<string, Card> = {
  "/2022/01/02/kaarean-papuvuoan-resepti/": { title: "Papuvuoka", page: kaareaPost(h(2, "Koulun papuvuoka") + p("4 ruokailijalle") + p("5 dl papuja", "1½ dl vettä") + ol("Liota pavut.", "Paista.")) },
  "/2022/02/03/kaarean-myllykeiton-resepti/": { title: "Myllykeitto", page: kaareaPost(h(2, "Koulun myllykeitto") + p("3 litraa") + h(3, "Ainesosat:") + p("Vaihe 1") + ul("1 l vettä", "2 dl jauhoja") + p("Vaihe 2") + ul("1 rkl voita") + h(3, "Valmistusohjeet:") + p("Vaihe 1") + ol("Kiehauta vesi.", "Vispaa jauhot.") + p("Vaihe 2") + ol("Lisää voi.") + p("Tarjoile leivän kanssa.")) },
  "/2023/03/04/mureke-ja-kastike/": { title: "Hernemureke ja kylmä kastike", page: kaareaPost(h(2, "Koulun hernemureke ja kylmä kastike") + p("4 ruokailijalle<br>") + h(5, "Hernemureke") + p("700 g herneitä", "2 munaa") + h(5, "Kylmä kastike") + p("2 dl jogurttia", "suolaa") + p("Tarjoiluun") + p("ruisleipää", "kurkkua") + h(5, "Valmistus") + ol("Soseuta herneet.<br />&nbsp;", "Paista.")) },
  "/2023/11/22/meheva-pilvipiirakka/": { title: "Mehevä pilvipiirakka", page: kaareaPost(h(2, "Kaarean pilvipiirakka (pellillinen)") + p("Ainesosat:") + p("Vaihe 1") + ul("2 munaa", "100 g sokeria") + p("Valmistusohjeet:") + p("Vaihe 1") + ol("Vatkaa.") + p("")) },
};
export const kaareaList = (posts: Record<string, Card>): string =>
  around("article", `<h1>Reseptit</h1>${Object.entries(posts).map(([path, { title }]) => `<div><a href="https://kaarea.fi${path}"><img src="a.jpg"/></a><a href="https://kaarea.fi${path}">${title}</a></div>`).join("")}<a href="https://kaarea.fi/ajankohtaista/">Kaikki uutiset</a><a href="https://evil.example/2022/01/02/vieras-resepti/">Vieras resepti</a>`);

export const NUORTEN_POSTS: Record<string, Card> = {
  "/opiskelu-ja-tyo/kalapata/": { title: "Kalapata", page: nuortenPost(h(2, "Tarvitset näitä:") + p("500 g kalaa", "3 dl vettä") + h(2, "Tee näin:") + p("Keitä.", "Nauti!")) },
  "/opiskelu-ja-tyo/lanttuburgeri/": { title: "Lanttuburgeri on syksyn uutuus!", page: nuortenPost(h(2, "Lanttupihvi (8 annosta)") + p("½ dl kermaa", "3 lanttua", "1 muna, esim. luomu") + h(3, "Tee näin:") + p("Pai\u00adsta.") + h(2, "Majoneesi") + p("Tämä on helppo.") + h(3, "Tarvitset:") + p("1 dl majoneesia") + p("suolaa") + h(3, "Toimi näin") + p("Sekoita.")) },
};
export const nuortenList = (posts: Record<string, Card>): string =>
  around("main", `<h1>Avainsana: suosikkireseptit</h1><ul>${Object.entries(posts).map(([path, { title }]) => `<li><h3 class="card-list-item-title"><a\n href="https://nuorten.hel.fi${path}"\n class="card-list-item-title__link">\n ${title}</a></h3></li>`).join("")}</ul><a href="https://nuorten.hel.fi/nuorten-helsinki/tietoa-palvelusta/">Tietoa</a>`);

/** It numbers its steps itself, and has headings that look like ingredients */
export const espooPage = (): string => around("main", `<h1>Kehuttu keitto</h1><p>Tarina.</p><h2>Raaka-aineet</h2><p>Pohja</p><p>4 dl vesi</p><p>200 g juureksia &amp; yrttejä</p><h3>Ohje</h3><p>1. Kuumenna vesi.</p><p>2. Lisää juurekset.</p><p>Hyvää talvea!</p>`);
