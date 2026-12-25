/**
 * A web page as its headings, paragraphs and list items, in their order, each with
 * its lines. No text is dropped but captions and scripts: what isn't in one of these
 * is a block without a name, so that a changed page loses nothing without a word.
 */
import { tidy, decode } from "../text.ts";
import { attribute } from "./tags.ts";

export interface Block {
  /** "h2", "p", "li", "button", or "" */
  tag: string;
  id: string;
  classes: string[];
  /** The list that it's in, also as a paragraph inside an item */
  list?: "ul" | "ol";
  /** Never empty ones */
  lines: string[];
}
export interface Link {
  href: string;
  text: string;
  /** Whether it's in a heading */
  heading: boolean;
}

/** They don't end a line. Anything else does */
const INLINE = new Set(["a", "abbr", "b", "bdi", "bdo", "cite", "code", "del", "em", "font", "i", "img", "ins", "mark", "q", "s", "small", "span", "strong", "sub", "sup", "time", "u", "wbr"]);
const LEFT_OUT = new Set(["script", "style", "svg", "picture", "figcaption", "noscript", "template"]);
const NAMED = /^(?:h[1-6]|p|li|button)$/;
export const isHeading = ({ tag }: Block): boolean => /^h[1-6]$/.test(tag);

/** What stands between the first `<name …>` and the last `</name>` */
export function inside(html: string, name: string): string {
  const [from, to] = [html.search(new RegExp(`<${name}[\\s>]`)), html.lastIndexOf(`</${name}>`)];
  if (from < 0 || to < from) throw new Error("Another form");
  return html.slice(from, to);
}

/** Where the tag ends that begins before `from`, or -1 when it's only a "<". A ">" in quotes doesn't end it */
function endOf(html: string, from: number, last: Record<string, number>): number {
  let before = "";
  for (let i = from; i < html.length; i++) {
    const c = html[i]!;
    if (c === ">") return i;
    if (c === "<") return -1;
    if ((c === '"' || c === "'") && before === "=") {
      if (i >= last[c]!) return -1;
      i = html.indexOf(c, i + 1);
    }
    if (c.trim()) before = c;
  }
  return -1;
}

export function readBlocks(html: string): { blocks: Block[]; links: Link[] } {
  const blocks: Block[] = [];
  const links: Link[] = [];
  const lists: ("ul" | "ol")[] = [];
  let block: Block = { tag: "", id: "", classes: [], lines: [] };
  let line = "";
  let link: Link | undefined;
  const endLine = () => {
    const text = tidy(decode(line));
    if (text) block.lines.push(text);
    line = "";
  };
  const next = (tag = "", id = "", classes: string[] = []) => {
    endLine();
    // A button says something by being there
    if (block.lines.length || block.tag === "button") blocks.push(block);
    const list = lists.at(-1);
    block = { tag, id, classes, lines: [], ...(list && { list }) };
  };
  const add = (text: string) => {
    line += text;
    if (link) link.text += text;
    if (link && isHeading(block) && text.trim()) link.heading = true;
  };
  const endLink = () => {
    if (link) links.push({ ...link, text: tidy(decode(link.text)) });
    link = undefined;
  };

  const last = { '"': html.lastIndexOf('"'), "'": html.lastIndexOf("'") };
  /** Where `mark` comes next, or -1. Not looked for again once it isn't there */
  const gone = new Set<string>();
  const find = (mark: string, from: number): number => {
    const at = gone.has(mark) ? -1 : html.indexOf(mark, from);
    if (at < 0) gone.add(mark);
    return at;
  };
  const NAME = /<(\/?)([a-z][a-z0-9-]*)/iy;
  for (let at = 0; at < html.length; ) {
    if (html[at] !== "<") {
      const to = html.indexOf("<", at);
      add(html.slice(at, to < 0 ? undefined : to));
      at = to < 0 ? html.length : to;
      continue;
    }
    const comment = html.startsWith("<!--", at) ? find("-->", at) : -1;
    if (comment >= 0) {
      at = comment + 3;
      continue;
    }
    NAME.lastIndex = at;
    const [start = "", closes, tag = ""] = NAME.exec(html) ?? [];
    const end = start ? endOf(html, at + start.length, last) : -1;
    if (end < 0) {
      add("<");
      at++;
      continue;
    }
    const name = tag.toLowerCase();
    const rest = html.slice(at + start.length, end);
    at = end + 1;
    if (LEFT_OUT.has(name)) {
      const after = closes ? -1 : find(`</${name}`, at);
      if (after >= 0) at = after;
    } else if (name === "br") endLine();
    // "1½" can be written as 1, a raised 1, a stroke and a 2: without a space that's 11/2
    else if (name === "sup" && !closes && /\d$/.test(line)) add(" ");
    else if (name === "a") {
      endLink();
      if (!closes) link = { href: attribute(rest, "href"), text: "", heading: false };
    } else if (name === "ul" || name === "ol") {
      endLine();
      if (closes) lists.pop();
      else lists.push(name);
      next();
    } else if (name === "button" && isHeading(block)) continue;
    else if (!INLINE.has(name)) {
      if (!closes && NAMED.test(name)) next(name, attribute(rest, "id"), attribute(rest, "class").split(/\s+/).filter(Boolean));
      else next();
    }
  }
  endLink();
  next();
  return { blocks, links };
}
