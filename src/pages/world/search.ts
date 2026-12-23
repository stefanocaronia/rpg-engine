import { comparableText } from "../../core/text.ts";
import type { PageType } from "../types.ts";
import { titlesOf } from "./find.ts";
import type { Page, PageMatch, World } from "./types.ts";

/** Pages of a type, or with a text in their name, fields or text; ignores case and the way accents are encoded. */
export function searchPages(world: World, query: { text?: string; type?: PageType; }): PageMatch[]
{
    const text = comparableText(query.text?.trim() ?? "");
    const matches: PageMatch[] = [];

    for (const page of world.pages.filter((candidate) => query.type === undefined || candidate.type === query.type)) {
        if (text === "" || comparableText(page.name).includes(text)) {
            matches.push({ page });
            continue;
        }

        const excerpt = fieldExcerpt(page, text) ?? textExcerpt(page, text);

        if (excerpt !== undefined) {
            matches.push({ page, excerpt });
        }
    }

    return matches;
}

/**
 * The pages of the campaign's game system with a text in their name or fields, of a type if given, with the field it is in; with no text, all those of that type (SYS-3).
 * Their text is the rules', which are read on their own.
 */
export function searchSystemPages(world: World, query: { text?: string; type?: PageType; }): PageMatch[]
{
    const text = comparableText(query.text?.trim() ?? "");
    // A page is found by its name in the campaign's language as by its own (SYS-13).
    const names = (page: Page): string[] => [page.name, ...titlesOf(page)].map(comparableText);
    const found = (world.system?.pages ?? []).filter((page) => query.type === undefined || page.type === query.type).flatMap((page): PageMatch[] => {
        if (text === "" || names(page).some((name) => name.includes(text))) {
            return [{ page }];
        }

        const excerpt = fieldExcerpt(page, text);
        return excerpt === undefined ? [] : [{ page, excerpt }];
    });

    // The name itself first, then its twins, as Shield (spell) beside the item, names that begin with the text, names that hold it, and last pages whose
    // fields do: Shield before Shield (spell) and Shield Guardian (D-195).
    const rankOf = (name: string): number => (name === text ? 0 : name.startsWith(`${text} (`) ? 1 : name.startsWith(text) ? 2 : 3);
    const rank = (match: PageMatch): number => (match.excerpt !== undefined ? 4 : Math.min(...names(match.page).map(rankOf)));

    return text === "" ? found : found.map((match, index) => ({ match, index })).sort((first, second) => rank(first.match) - rank(second.match) || first.index - second.index).map(({ match }) => match);
}

function fieldExcerpt(page: Page, text: string): string | undefined
{
    // A picture's file name says nothing the page does not: the Worg's direwolf.svg is no wolf to look for.
    for (const [name, value] of Object.entries(page.fields).filter(([field]) => comparableText(field) !== "image")) {
        const shown = typeof value === "string" ? value : JSON.stringify(value);

        if (comparableText(shown).includes(text)) {
            return shorten(`${name}: ${shown}`);
        }
    }

    return undefined;
}

function textExcerpt(page: Page, text: string): string | undefined
{
    const line = page.body.split("\n").find((candidate) => comparableText(candidate).includes(text));
    return line === undefined ? undefined : shorten(line.trim());
}

function shorten(text: string): string
{
    return text.length > 120 ? `${text.slice(0, 119)}…` : text;
}
