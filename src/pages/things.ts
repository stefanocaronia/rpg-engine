// What an entry of a list of things names (SYS-13, CON-13): a page by the whole of its name, an alias or its name in the campaign's language; else no page, and the pages
// it may mean, which the engine never links by itself.
import { comparableText } from "../core/text.ts";
import { countedText, readEntry, stackEntry } from "./stacks/entry.ts";
import { canCount, goodsLinked, isKind, pageNamedQuietly } from "./stacks/kinds.ts";
import { canHold, containerFieldOf } from "./standard-fields.ts";
import type { PageType } from "./types.ts";
import { type Page, pageNamed, pagesWithName, systemPageNamed, systemPagesTitled, textsIn, titlesOf, type World } from "./world.ts";

/**
 * What an entry of text names: the one page, with the entry written as a link to it and, for a section several pages share, the holder's list that chose it
 * (D-616); or the pages it may be, of which none is picked.
 */
export type NamedEntry = { page: Page; link: string; by?: string; } | { pages: Page[]; };

/** An entry of a list of things that names no page (CON-13): its words, the count a text gives, and the pages it may mean, at most five. */
export interface StrayThing
{
    entry: string;
    words: string;
    count?: number;
    candidates: Page[];
    /** Whether the candidates only have a word alike, as lancio and Lancia: none is sure, and no entry is given ready (CON-13). */
    alike?: boolean;
    /** The entry the first candidate would be, only for a name whole inside the words: [[Chain Mail|una cotta di maglia]], [[Torch|Torcia]] <how many> for goods. */
    example?: string;
    /** Whether that example is goods with how many, never the words as its label: due torce in a label is one torch (STK-3). */
    goods?: boolean;
    /** In a list of sections, the section of each candidate the entry may mean, as Archery of Fighter for Tiro (SYS-14). */
    sections?: string[];
}

// The fewest letters a word of an entry and a name begin with alike, for the name to be a candidate: torce gives Torcia (CON-13).
const sharedBeginning = 4;
const mostCandidates = 5;
// Scripts written without spaces between words, where a name is found as a run of characters (CON-13).
const unspacedScript = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const wordCharacter = /[\p{L}\p{M}\p{N}]/u;

/** Whether a field is a list of things whose entries name pages (SYS-13): what a container holds and what a character has equipped. */
export function isThingList(field: string): boolean
{
    return ["inventory", "contains", "equipped"].includes(comparableText(field));
}

/** The lists of things a page of a type holds (CON-13): its container field, and what a character has equipped. */
export function thingListsOf(type: PageType | undefined): string[]
{
    return [containerFieldOf(type), ...(type === "character" ? ["equipped"] : [])].filter((field) => field !== undefined);
}

/**
 * What an entry of text in a list of things names, for a holder of a type (SYS-13): a page the list may hold by the whole entry, or by the words of a count, as Torcia 3
 * for [[Torch|Torcia]] 3, only a kind's. A name or an alias wins over a name in the campaign's language. Undefined for a link, or text that names no page.
 */
export function namedEntry(world: World, holder: PageType | undefined, entry: string): NamedEntry | undefined
{
    if (readEntry(entry).shape !== "text") {
        return undefined;
    }

    const words = entry.trim();
    const whole = heldCandidates(world, holder, words);

    if (whole.length > 0) {
        return whole.length > 1 ? { pages: whole } : { page: whole[0], link: linkTo(whole[0], words) };
    }

    const counted = countedText(words);
    // Only what may be counted: a page with a story of its own in another place stays text, as before (STK-10).
    const kinds = counted === undefined ? [] : heldCandidates(world, holder, counted.name).filter((page) => canCount(world, page));

    if (counted === undefined || kinds.length === 0) {
        return undefined;
    }

    return kinds.length > 1 ? { pages: kinds } : { page: kinds[0], link: stackEntry(kinds[0].name, counted.count, counted.name) };
}

/**
 * An entry a list of things holds that names no page (CON-13): text, or a link alone to a page that is not there, with the pages it may mean. Undefined for an entry
 * that names one by its own name, a stack, what the stacks' own checks say (a count inside a text that names a kind, a name of goods in a container's list) and while
 * the campaign's system is missing.
 */
export function strayThing(world: World, holder: { name: string; type?: PageType; }, field: string, entry: string): StrayThing | undefined
{
    const read = readEntry(entry);

    if (world.noSystem === true || world.missingSystem !== undefined || !["text", "link"].includes(read.shape)) {
        return undefined;
    }

    // Only a container's own list counts goods: what a character has equipped is links alone (STK-1).
    const counts = comparableText(field) === containerFieldOf(holder.type);

    if (read.shape === "link") {
        // A link leads to a page's own name, never to an alias (LNK-4): goods by an alias are the stacks' checks', in their units (STK-10).
        const there = pagesWithName(world, read.page).length > 0 || systemPageNamed(world, read.page) !== undefined;

        if (there || (counts && goodsLinked(world, read.page) !== undefined) || comparableText(read.page) === comparableText(holder.name)) {
            return undefined;
        }

        return withExample(world, { entry: entry.trim(), words: read.label ?? read.page, ...candidatesFor(world, holder, field, `${read.page} ${read.label ?? ""}`) }, counts);
    }

    const counted = countedText(entry);
    const kind = counted === undefined ? undefined : pageNamedQuietly(world, counted.name);

    if (kind !== undefined && isKind(world, kind)) {
        return undefined;
    }

    const words = counted?.name ?? entry.trim();
    return withExample(world, { entry: entry.trim(), words, ...(counted === undefined ? {} : { count: counted.count }), ...candidatesFor(world, holder, field, entry) }, counts);
}

/**
 * The pages a list of things may hold that an entry may mean (CON-13): those whose name, an alias or its name in the campaign's language is whole inside the words, as
 * whole words where the script has spaces, the longest first; when none is, those whose name is a word of the entry but for its ending, as torce and Torcia. At most
 * five.
 */
export function thingCandidates(world: World, holder: { name: string; type?: PageType; }, field: string, words: string): Page[]
{
    return candidatesFor(world, holder, field, words).candidates;
}

/** A candidate as find writes it: Chain Mail «Cotta di maglia» (item). */
export function candidateText(page: Page): string
{
    const title = page.title === undefined || comparableText(page.title) === comparableText(page.name) ? "" : ` «${page.title}»`;
    return `${page.name}${title} (${page.type ?? "page"})`;
}

/** " Lantern «Lanterna» (item).", or by a word alike, none sure, with no entry ready: what follows "may be" for a stray thing's candidates (CON-13). */
export function candidatesText(stray: StrayThing): string
{
    const pages = stray.candidates.map((page, index) => (stray.sections === undefined ? candidateText(page) : `[[${page.name}#${stray.sections[index]}]]`)).join(", ");
    const count = stray.count === undefined ? "" : ` ${stray.count}`;
    return stray.alike === true ? `, by a word alike: ${pages}; none is sure: give the one meant as [[<name>|<your words>]]${count}, or find "${stray.words}".` : ` ${pages}.`;
}

/**
 * Why a write refuses the stray things it adds to a list (CON-13), said once for them all: what each may mean, and the two ways, a link to the one meant with the
 * master's words as its label, or a new thing written in the hands of who holds it.
 */
export function strayThingsMessage(holder: { name: string; type?: PageType; path: string; }, field: string, strays: StrayThing[]): string
{
    const quoted = strays.map((stray) => `"${stray.entry}"`);
    const what = strays.length === 1 ? `${quoted[0]} is no page` : `${quoted.slice(0, -1).join(", ")} and ${quoted.at(-1) ?? ""} are no pages`;
    const lists = `${what}: ${field} lists only pages that exist, of the campaign or of the system.`;
    const meant = strays.filter((stray) => stray.candidates.length > 0).map((stray) => `"${stray.entry}" may be${candidatesText(stray)}`);
    const first = strays.find((stray) => stray.example !== undefined);
    const type = comparableText(field) === "contains" && holder.type === "place" ? "type item (or character, place)" : "type item";
    const into = newThingCall(holder, type);
    const how = first?.goods === true ? "as a link with how many" : "as a link with your words as its label";
    const link = first === undefined ? "" : ` Give the one meant ${how}, such as ${field}="${first.example ?? ""}"; if it is a new thing,`;
    const fresh = first === undefined ? ` If it is a new thing, write its page with who holds it: ${into}; if it has a page by another name, find shows it.` : ` write its page with who holds it: ${into}.`;
    return [lists, ...meant].join(" ") + link + fresh;
}

/** write "<name>", type item, in Bruna: the call for a new thing in the hands of who holds it, written first when it is not yet (CON-13). */
export function newThingCall(holder: { name: string; path: string; }, type = "type item"): string
{
    return holder.path === "" ? `write ${holder.name} without it first, then write "<name>", ${type}, in ${holder.name}` : `write "<name>", ${type}, in ${holder.name}`;
}

/** The candidates of thingCandidates, and whether they only have a word alike, of which none is sure (CON-13). */
function candidatesFor(world: World, holder: { name: string; type?: PageType; }, field: string, words: string): { candidates: Page[]; alike?: boolean; }
{
    const holds = comparableText(field) === "equipped" ? "character" : holder.type;
    const fits = (page: Page): boolean => canHold(holds, page.type) && (page.system === undefined || page.type === "item") && comparableText(page.name) !== comparableText(holder.name);
    return pagesMeant(world, fits, words);
}

/**
 * The pages `fits` takes that an entry may mean (CON-13, SYS-14): those whose name, an alias or its name in the campaign's language is whole inside the words, the
 * longest first; when none is, those with a word alike, of which none is sure. At most five.
 */
export function pagesMeant(world: World, fits: (page: Page) => boolean, words: string): { candidates: Page[]; alike?: boolean; }
{
    const text = comparableText(words.trim());
    const pages = [...world.pages, ...(world.system?.pages ?? [])].filter(fits);
    const inside = pages.flatMap((page) => {
        const longest = Math.max(...namesOf(page).map((name) => (holdsWhole(text, name) ? name.length : 0)));
        return longest > 0 ? [{ page, rank: longest }] : [];
    });
    const entryWords = text.split(/[^\p{L}\p{M}\p{N}]+/u).filter((word) => [...word].length >= sharedBeginning && !unspacedScript.test(word));

    // A word and a whole name alike but for the last two letters of each, four at least: torce and Torcia, torches and Torch; never quaderno and Quadrelli, nor
    // sacro and Sacro vendicatore, a name that only begins with the word.
    const alike = (word: string, name: string): number => {
        const shared = sameBeginning(word, name);
        return shared >= Math.max(sharedBeginning, [...word].length - 2, [...name].length - 2) ? shared : 0;
    };

    const begun = pages.filter((page) => !inside.some((found) => found.page === page)).flatMap((page) => {
        const shared = Math.max(0, ...namesOf(page).flatMap((name) => entryWords.map((word) => alike(word, name))));
        return shared > 0 ? [{ page, rank: shared }] : [];
    });
    const ordered = (found: { page: Page; rank: number; }[]): Page[] =>
        found.sort((one, other) => other.rank - one.rank || one.page.name.length - other.page.name.length || one.page.name.localeCompare(other.page.name)).map((one) => one.page);
    // A name whole inside the entry is the better guess: the names alike are given only without one.
    return inside.length > 0 || begun.length === 0
        ? { candidates: ordered(inside).slice(0, mostCandidates) }
        : { candidates: ordered(begun).slice(0, mostCandidates), alike: true };
}

/** The pages a list of a holder of this type may hold that go by these words, by the order of SYS-3, then by their name in the campaign's language. */
function heldCandidates(world: World, holder: PageType | undefined, words: string): Page[]
{
    let named: Page | undefined;

    try {
        named = pageNamed(world, words);
    } catch {
        // Two pages of the campaign by that name or alias: validate says which, and the entry stays as written.
        return [];
    }

    // A page of the system is in a container only as goods, an item (SYS-6).
    const held = (page: Page): boolean => canHold(holder, page.type) && (page.system === undefined || page.type === "item");
    return (named === undefined ? systemPagesTitled(world, words) : [named]).filter(held);
}

/**
 * A stray thing with the entry its first candidate would be: a stack for a count, goods with how many to write, else a link with the words as its label. Of several
 * candidates each may be a part of what the words tell, as the rope in a pack described at length: the label is then the page's own name, never the whole entry.
 * Goods with how many only in a list that counts them.
 */
function withExample(world: World, stray: StrayThing, counts: boolean): StrayThing
{
    const page = stray.candidates[0];

    if (page === undefined || stray.alike === true) {
        return stray;
    }

    if (counts && stray.count === undefined && isKind(world, page)) {
        return { ...stray, example: `${linkTo(page, page.title ?? page.name)} <how many>`, goods: true };
    }

    const label = stray.candidates.length > 1 ? (page.title ?? page.name) : stray.words;
    return { ...stray, example: stray.count !== undefined ? stackEntry(page.name, stray.count, label) : linkTo(page, label) };
}

/** A page's names as they are compared: its own, its aliases and its name in the campaign's language. */
function namesOf(page: Page): string[]
{
    return [page.name, ...textsIn(page.fields.aliases), ...titlesOf(page)].map((name) => comparableText(name.trim())).filter((name) => name !== "");
}

/** Whether a name is in a text whole: with no letter of the same word beside it, but in a script written without spaces. */
function holdsWhole(text: string, name: string): boolean
{
    for (let at = text.indexOf(name); at !== -1; at = text.indexOf(name, at + 1)) {
        if (!sameWord(text[at - 1], text[at]) && !sameWord(text[at + name.length - 1], text[at + name.length])) {
            return true;
        }
    }

    return false;
}

/** Whether two characters side by side are of one word: both letters or digits of a script written with spaces. */
function sameWord(before: string | undefined, after: string | undefined): boolean
{
    const inWord = (character: string | undefined): boolean => character !== undefined && wordCharacter.test(character) && !unspacedScript.test(character);
    return inWord(before) && inWord(after);
}

/** How many letters a word and the start of a name have alike. */
function sameBeginning(word: string, name: string): number
{
    const [letters, start] = [[...word], [...name]];
    const differs = letters.findIndex((letter, index) => letter !== start[index]);
    return differs === -1 ? letters.length : differs;
}

/** [[Chain Mail|Cotta di maglia]]: the link to a page with the words given as its label, unless they are its name. */
export function linkTo(page: Page, words: string): string
{
    return comparableText(words) === comparableText(page.name) && words === page.name ? `[[${page.name}]]` : `[[${page.name}|${words}]]`;
}
