// The system's lists of pages (SYS-14, D-614): page-lists gives each the type of its pages, or section for the sections of a page. An entry names one that exists,
// as in a list of things (CON-13), with a number or a value after it when the list has one; a bare name in a list of sections is a section of who holds it.
import { comparableText } from "../core/text.ts";
import { baseChain, inheritedFields } from "./inheritance.ts";
import { links, sectionTitles } from "./markdown.ts";
import { pageNamedQuietly } from "./stacks/kinds.ts";
import { candidatesText, linkTo, type NamedEntry, namedEntry, pagesMeant, type StrayThing, strayThing, thingListsOf } from "./things.ts";
import type { PageType } from "./types.ts";
import { type Page, pagesWithName, systemPageNamed, systemPagesTitled, textsIn, type World } from "./world.ts";

/**
 * Who holds a list: its name and type; its text, where a bare name in a list of sections is one of its sections; and its fields, whose page lists say which of
 * the pages that share a section's name is its own (SYS-14, D-616).
 */
export interface ListHolder
{
    name: string;
    type?: PageType;
    body?: string;
    fields?: Record<string, unknown>;
}

/** The type of the pages a list of the system holds, or section, as page-lists declares it (SYS-14); undefined for any other list. */
export function pageListType(world: World, field: string): string | undefined
{
    return Object.entries(world.system?.pageLists ?? {}).find(([list]) => comparableText(list) === comparableText(field))?.[1];
}

/** The lists of a page whose entries name pages that exist: its lists of things (CON-13), and those of the system's page-lists it writes (SYS-14). */
export function namingListsOf(world: World, page: Page): string[]
{
    return [...thingListsOf(page.type), ...Object.keys(page.fields).filter((field) => pageListType(world, field) !== undefined)];
}

/** An entry of a list that names no page as the list takes it: of a list of things (CON-13), or of a page list of the system (SYS-14); undefined for one that does. */
export function strayEntry(world: World, holder: ListHolder, field: string, entry: string): StrayThing | undefined
{
    const type = pageListType(world, field);
    return type === undefined ? strayThing(world, holder, field, entry) : strayListed(world, holder, type, entry);
}

/** What an entry of text names in a list (SYS-13): in a page list, a page of its type by its name or its name in the campaign's language, or a section (SYS-14). */
export function entryNamed(world: World, holder: ListHolder, field: string, entry: string): NamedEntry | undefined
{
    const type = pageListType(world, field);
    return type === undefined ? namedEntry(world, holder.type, entry) : listedEntry(world, holder, type, entry);
}

/**
 * Where an entry of a page list leads (SYS-14): its page, or its section as Fighter#Archery, one of who holds it as Ettore#Keen Eye; undefined for an entry that
 * names none, and in any other list.
 */
export function entryReference(world: World, holder: ListHolder, field: string, entry: string): string | undefined
{
    const type = pageListType(world, field);

    if (type === undefined) {
        return undefined;
    }

    const read = readListed(entry);

    if (read.link !== undefined) {
        return read.link.section === undefined ? read.link.page : `${read.link.page}#${read.link.section}`;
    }

    if (type === "section" && !read.other && namesSection(world, holder, read)) {
        return `${holder.name}#${read.words}`;
    }

    const named = listedEntry(world, holder, type, entry);
    const section = named !== undefined && "link" in named ? /#([^\]|]+)/.exec(named.link)?.[1] : undefined;
    return named === undefined || "pages" in named ? undefined : section === undefined ? named.page.name : `${named.page.name}#${section}`;
}

/** Why a write refuses the entries it adds to a page list (SYS-14), said once for them all: what each may mean, and how to give one. */
export function strayListedMessage(holder: ListHolder, field: string, type: string, strays: StrayThing[]): string
{
    const quoted = (some: StrayThing[]): string => some.map((stray) => `"${stray.entry}"`).join(", ");
    // A section that more than one page has, as a fighting style of three classes: the link says which.
    const several = type === "section" ? strays.filter((stray) => stray.candidates.length > 1) : [];
    const none = strays.filter((stray) => !several.includes(stray));
    const lists = [
        ...(several.length === 0 ? [] : [`${quoted(several)} ${several.length === 1 ? "is a section" : "are sections"} of more than one page: ${field} takes the one meant, as [[<page>#<section>]].`]),
        ...(none.length === 0
            ? []
            : type === "section"
            ? [`${quoted(none)} ${none.length === 1 ? "is" : "are"} no section: ${field} lists sections of pages, each as [[<page>#<section>]], or by its name one of ${holder.name}'s own.`]
            : [`${quoted(none)} ${none.length === 1 ? "is" : "are"} no ${type} page: ${field} lists only ${type} pages that exist, of the campaign or of the system.`]),
    ].join(" ");
    const meant = strays.filter((stray) => stray.candidates.length > 0).map((stray) => `"${stray.entry}" may be${candidatesText(stray)}`);
    const first = strays.find((stray) => stray.example !== undefined);
    const link = first === undefined ? "" : ` Give the one meant as a link, with your words as its label, such as ${field}="${first.example ?? ""}".`;
    const fresh = type === "section" ? " find shows the pages, and show a page its sections." : ` A new one gets its page first: write "<name>", type ${type}; find shows those there are.`;
    return [lists, ...meant].join(" ") + link + fresh;
}

/** An entry of a page list as written (SYS-14): its link, or its words, apart from a number or a value in parentheses after it, as [[Fighter]] 3 (FOR-2). */
function readListed(entry: string): { link?: { page: string; section?: string; label?: string; }; words: string; tail: string; other: boolean; }
{
    const [, main = entry.trim(), tail = ""] = /^(.*?\S)(\s+[+-]?\d+|\s*\([^()]*\))?$/s.exec(entry.trim()) ?? [];
    const found = links(main);
    const alone = found.length === 1 && /^\[\[[^\][]+\]\]$/.test(main);
    const label = /\|([^\]]*)\]\]$/.exec(main)?.[1]?.trim();
    const link = alone ? { page: found[0].page, ...(found[0].section === undefined ? {} : { section: found[0].section }), ...(label === undefined ? {} : { label }) } : undefined;
    return { ...(link === undefined ? {} : { link }), words: link?.label ?? link?.section ?? link?.page ?? main, tail, other: found.length > 0 && !alone };
}

/** An entry of a page list that names nothing as the list takes it (SYS-14), with what it may mean; undefined for one that does, and while the system is missing. */
function strayListed(world: World, holder: ListHolder, type: string, entry: string): StrayThing | undefined
{
    if (world.noSystem === true || world.missingSystem !== undefined) {
        return undefined;
    }

    const read = readListed(entry);

    if (type === "section") {
        return namesSection(world, holder, read) ? undefined : withSections(world, holder, entry, read);
    }

    const page = read.link === undefined || read.link.section !== undefined ? undefined : pagesWithName(world, read.link.page)[0] ?? systemPageNamed(world, read.link.page);

    if (page?.type === type) {
        return undefined;
    }

    const meant = read.other ? { candidates: [] } : pagesMeant(world, (one) => one.type === type, `${read.link?.page ?? ""} ${read.words}`);
    const first = meant.alike === true ? undefined : meant.candidates[0];
    return { entry: entry.trim(), words: read.words, ...meant, ...(first === undefined ? {} : { example: `${linkTo(first, read.words)}${read.tail}` }) };
}

/** What an entry of text names in a page list (SYS-14): a page of the list's type, or a section; a section of who holds it stays as written. */
function listedEntry(world: World, holder: ListHolder, type: string, entry: string): NamedEntry | undefined
{
    const read = readListed(entry);

    if (read.link !== undefined || read.other) {
        return undefined;
    }

    if (type === "section") {
        const found = namesSection(world, holder, read) ? [] : sectionsNamed(world, read.words);
        const own = found.length > 1 ? ownSections(world, holder, found) : [];
        const [one]: { page: Page; section: string; by?: string; }[] = own.length === 1 ? own : found;

        if (found.length === 0) {
            return undefined;
        }

        return found.length > 1 && own.length !== 1
            ? { pages: found.map((each) => each.page) }
            : { page: one.page, link: `${sectionLink(one, read.words)}${read.tail}`, ...(one.by === undefined ? {} : { by: one.by }) };
    }

    const named = pageNamedQuietly(world, read.words);
    const pages = (named === undefined ? systemPagesTitled(world, read.words) : [named]).filter((page) => page.type === type);
    return pages.length === 0 ? undefined : pages.length > 1 ? { pages } : { page: pages[0], link: `${linkTo(pages[0], read.words)}${read.tail}` };
}

/** Whether an entry of a list of sections names one that exists: a link to a section of a page or of what it derives from, or a section of who holds it by its name. */
function namesSection(world: World, holder: ListHolder, read: ReturnType<typeof readListed>): boolean
{
    if (read.link === undefined) {
        const own = holder.body ?? pagesWithName(world, holder.name)[0]?.body ?? "";
        return !read.other && hasSection(own, read.words);
    }

    const page = pagesWithName(world, read.link.page)[0] ?? systemPageNamed(world, read.link.page);
    const section = read.link.section;
    return page !== undefined && section !== undefined && [page, ...baseChain(world, page)].some((one) => hasSection(one.body, section));
}

/** A stray entry of a list of sections, with the sections of that name the pages have, in their language or the campaign's, the one there is as the example. */
function withSections(world: World, holder: ListHolder, entry: string, read: ReturnType<typeof readListed>): StrayThing
{
    const all = read.other ? [] : sectionsNamed(world, read.words);
    const own = all.length > 1 ? ownSections(world, holder, all) : [];
    // The holder's own first, so that the five named hold them.
    const found = [...own, ...all.filter((one) => !own.some((mine) => mine.page === one.page && mine.section === one.section))].slice(0, 5);
    const one = all.length === 1 ? all[0] : own.length === 1 ? own[0] : undefined;
    const example = one === undefined ? undefined : `${sectionLink(one, read.words)}${read.tail}`;
    return { entry: entry.trim(), words: read.words, candidates: found.map((one) => one.page), sections: found.map((one) => one.section), ...(example === undefined ? {} : { example }) };
}

/**
 * Of the sections that share a name, those of a page the holder lists in its other page lists, or one of them derives from, as a fighter's Defense of the
 * Fighter it lists in classes (D-616): each with the list that names its page.
 */
function ownSections(world: World, holder: ListHolder, found: { page: Page; section: string; }[]): { page: Page; section: string; by: string; }[]
{
    // Of each page listed, the nearest of it and its bases that has the section: a page derived from another, both having it, is one.
    const nearest = ownPages(world, holder).flatMap(({ page, field }) => {
        const one = [page, ...baseChain(world, page)].flatMap((each) => found.filter((candidate) => candidate.page === each))[0];
        return one === undefined ? [] : [{ ...one, by: field }];
    });
    return nearest.filter((one, index) => nearest.findIndex((other) => other.page === one.page && other.section === one.section) === index);
}

/**
 * The pages of their type the holder lists in its page lists that are not of sections, as its classes, its own or from what it derives from (INH-4): by their
 * link, or by their name or name in the language (SYS-13).
 */
function ownPages(world: World, holder: ListHolder): { page: Page; field: string; }[]
{
    const fields = inheritedFields(world, { name: holder.name, ...(holder.type === undefined ? {} : { type: holder.type }), path: "", body: holder.body ?? "", fields: holder.fields ?? {} });
    return Object.entries(fields).flatMap(([field, value]) => {
        const type = pageListType(world, field);
        return type === undefined || type === "section" ? [] : textsIn(value).flatMap((entry) => {
            const read = readListed(entry);
            const linked = read.link === undefined || read.link.section !== undefined ? undefined : pagesWithName(world, read.link.page)[0] ?? systemPageNamed(world, read.link.page);
            const named = read.link === undefined ? listedEntry(world, holder, type, entry) : undefined;
            const found = linked ?? (named !== undefined && "page" in named ? named.page : undefined);
            return found === undefined || found.type !== type ? [] : [{ page: found, field }];
        });
    });
}

/** The title in the campaign's language of a section of a page of the system, as Tiro for Fighter#Archery; undefined when its translation has none (SYS-14). */
export function sectionInLanguage(world: World, page: Page, section: string): string | undefined
{
    return translatedTitles(world, page).find(([, own]) => comparableText(own) === comparableText(section))?.[0];
}

// By world, the sections of every page by their title, in its own language and, for a page of the system, in the campaign's.
const sectionsByWorld = new WeakMap<World, Map<string, { page: Page; section: string; }[]>>();

/** The sections of the pages, of the campaign and of the system, that have a title, by its words: in the page's own language, or in the campaign's (SYS-14). */
function sectionsNamed(world: World, words: string): { page: Page; section: string; }[]
{
    let titles = sectionsByWorld.get(world);

    if (titles === undefined) {
        titles = new Map();

        for (const page of [...world.pages, ...(world.system?.pages ?? [])]) {
            const named = [...sectionTitles(page.body).map((title) => [title, title]), ...translatedTitles(world, page)];

            for (const [title, section] of named) {
                const key = comparableText(title);
                const known = titles.get(key) ?? [];

                if (!known.some((one) => one.page === page && one.section === section)) {
                    titles.set(key, [...known, { page, section }]);
                }
            }
        }

        sectionsByWorld.set(world, titles);
    }

    return titles.get(comparableText(words.trim())) ?? [];
}

/**
 * The titles of a page's translation, each with the section of its own text it is: by the system's words, as Tiro for Archery, since a translation may order
 * sections otherwise, as the Italian fighting styles; the others by their place, where the two have as many.
 */
function translatedTitles(world: World, page: Page): [string, string][]
{
    if (page.translated === undefined) {
        return [];
    }

    const own = sectionTitles(page.body);
    const translated = sectionTitles(page.translated);
    const words = Object.entries(world.words ?? {});
    const inTranslation = (word: string): string | undefined => translated.find((title) => comparableText(title) === comparableText(word));
    const byWord = own.flatMap((title): [string, string][] => {
        const word = words.find(([english]) => comparableText(english) === comparableText(title))?.[1];
        const found = word === undefined ? undefined : inTranslation(word);
        return found === undefined ? [] : [[found, title]];
    });
    const taken = new Set(byWord.flatMap(([found, title]) => [`t ${comparableText(found)}`, `o ${comparableText(title)}`]));
    const byPlace = translated.length !== own.length
        ? []
        : translated.flatMap((title, index): [string, string][] => (taken.has(`t ${comparableText(title)}`) || taken.has(`o ${comparableText(own[index])}`) ? [] : [[title, own[index]]]));
    return [...byWord, ...byPlace];
}

/** [[Fighter#Archery|Tiro]]: the link to a section, with the words given as its label, unless they are its title. */
function sectionLink(found: { page: Page; section: string; }, words: string): string
{
    return comparableText(words) === comparableText(found.section) ? `[[${found.page.name}#${found.section}]]` : `[[${found.page.name}#${found.section}|${words}]]`;
}

/** Whether a text has a section of that title. */
function hasSection(text: string, title: string): boolean
{
    return sectionTitles(text).some((one) => comparableText(one) === comparableText(title.trim()));
}
