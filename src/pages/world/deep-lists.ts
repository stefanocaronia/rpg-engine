import { comparableText, valueNamed } from "../../core/text.ts";
import { readEntry } from "../stacks/entry.ts";
import { findPage, pagesWithName, systemPageNamed } from "./find.ts";
import { linksIn, textsIn } from "./links.ts";
import type { Page, World } from "./types.ts";

/** The pages of the system's bonus lists a page names (FOR-5, D-449): an attuned ring, a feat; of a list given only while in another, only those in it too, as a ring worn (BND-4). */
export function bonusPages(world: World, fields: Record<string, unknown>): Page[]
{
    return (world.system?.bonusLists ?? []).flatMap((list) => {
        const value = valueNamed(fields, list);
        // A deep list gives once for each piece, a stack of two twice (SYS-15).
        const named = isDeepList(world, list) ? textsIn(deepListValue(world, list, value)).flatMap(entryPieces) : linksIn(value);
        const whileIn = world.system?.bonusWhile?.[list];
        const held = whileIn === undefined ? undefined : linksIn(valueNamed(fields, whileIn)).map(comparableText);
        return named.filter((name) => held === undefined || held.includes(comparableText(name))).flatMap((name) => findPage(world, name) ?? []);
    });
}

/**
 * A list as the formulas read it (SYS-15, D-661): a deep list of the system, each entry as written, then the entries its item's page holds in contains, at any
 * depth and in order, each with its own number, as a chip in the socket of an implant; every entry counts each time it is written, as an option fitted in both
 * eyes; a container already opened is not opened again, which stops a chain that comes back (CON-3). Any other list as it is written.
 */
export function deepListValue(world: World, list: string, value: unknown): unknown
{
    if (value === undefined || value === null || !isDeepList(world, list)) {
        return value;
    }

    const written = Array.isArray(value) ? value : [value];
    const opened = new Set<Page>();
    const read: unknown[] = [];

    const walk = (entry: unknown): void => {
        read.push(entry);
        const [name] = entryPageName(entry);
        const page = name === undefined ? undefined : (pagesWithName(world, name)[0] ?? systemPageNamed(world, name));

        if (page?.type !== "item" || opened.has(page)) {
            return;
        }

        opened.add(page);

        textsIn(page.fields.contains).forEach(walk);
    };

    written.forEach(walk);
    return read.length === written.length ? value : read;
}

/** Whether the system reads a list in depth, by its pieces (SYS-15). */
export function isDeepList(world: World, list: string): boolean
{
    return (world.system?.deepLists ?? []).some((deep) => comparableText(deep) === comparableText(list));
}

/** The page an entry names once for each piece, as twice for [[X]] 2 (STK-1); none for text or a section. */
function entryPieces(entry: string): string[]
{
    const read = readEntry(entry);
    return read.shape === "stack" ? Array.from({ length: read.count }, () => read.page) : entryPageName(entry);
}

/** The page an entry of a list names, alone or with a count (STK-1): none for text, a section or a link with something else beside it. */
function entryPageName(entry: unknown): string[]
{
    const read = typeof entry === "string" ? readEntry(entry) : undefined;
    return read === undefined || read.shape === "text" || read.shape === "other" || (read.shape === "link" && read.section !== undefined) ? [] : [read.page];
}
