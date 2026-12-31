// The sections of a page of the game system by their titles in the campaign's language (SYS-14): which of its own each one of its translation is.
import { comparableText } from "../core/text.ts";
import { sectionTitles } from "./markdown.ts";
import type { Page } from "./world/index.ts";

/**
 * The titles of a page's translation, each with the section of its own text it is: by the system's `words`, as Tiro for Archery; the others by their place, where
 * the two have as many and every word stands in its own place, since a translation that orders its sections otherwise would give one the text of another. Of two
 * the translation gives one title, as a unicorn's hooves and those of its legendary action, only the first is found by it: the other is left out.
 */
export function translatedTitles(page: Pick<Page, "body" | "translated">, words: Record<string, string> | undefined): [string, string][]
{
    if (page.translated === undefined) {
        return [];
    }

    const own = sectionTitles(page.body);
    const firsts = (pairs: [string, string][]): [string, string][] => pairs.filter(([title], index) => pairs.findIndex(([other]) => comparableText(other) === comparableText(title)) === index);
    const translated = sectionTitles(page.translated);
    const places = translated.map(comparableText);
    const inWords = new Map(Object.entries(words ?? {}).map(([english, word]) => [comparableText(english), comparableText(word)]));
    const byWord = own.flatMap((title, index) => {
        const word = inWords.get(comparableText(title));
        const place = word === undefined ? -1 : places.indexOf(word);
        return place === -1 ? [] : [{ index, place }];
    });

    if (own.length !== translated.length || byWord.some(({ index, place }) => index !== place)) {
        return firsts(byWord.map(({ index, place }) => [translated[place], own[index]]));
    }

    return firsts(translated.map((title, index) => [title, own[index]]));
}
