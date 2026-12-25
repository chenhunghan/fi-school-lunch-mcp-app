/**
 * HTML as a row of tags and texts in their order. Palmia's pages close some
 * elements that they never opened, so a tree would put things in the wrong place.
 */
import { decode } from "../text.ts";

export interface Tag {
  name: string;
  classes: string[];
  title: string;
}
export interface Reader {
  /** An element begins. A function given back gets the text up to the end of the first element of the same name */
  open(tag: Tag): ((text: string) => void) | undefined;
}

const PIECE = /<(\/?)([a-z][a-z0-9]*)([^>]*)>|[^<]+|</gi;
export const attribute = (all: string, name: string): string => decode(new RegExp(`\\s${name}="([^"]*)"`, "i").exec(all)?.[1] ?? "");

export function readTags(html: string, reader: Reader): void {
  let taking: { name: string; text: string; done: (text: string) => void } | undefined;
  for (const [piece, closes, tag, rest = ""] of html.matchAll(PIECE)) {
    const name = tag?.toLowerCase();
    if (!name) {
      if (taking) taking.text += piece;
    } else if (closes) {
      if (taking?.name !== name) continue;
      const { done, text } = taking;
      taking = undefined;
      done(decode(text));
    } else {
      const done = reader.open({ name, classes: attribute(rest, "class").split(/\s+/).filter(Boolean), title: attribute(rest, "title") });
      if (done) taking = { name, text: "", done };
    }
  }
}
