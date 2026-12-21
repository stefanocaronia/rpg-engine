import { basename, join, relative, resolve, sep } from "node:path";
import { isReservedName } from "../core/archive-paths.ts";
import type { FieldKind } from "../core/field-kind.ts";
import { translationFolder } from "../core/files.ts";
import type { Formula, SystemFormulas } from "../core/formula.ts";
import { frozen } from "../core/frozen.ts";
import type { ProgressionRule } from "../core/progression-rule.ts";
import { files } from "../core/store.ts";
import { comparableText, textPrint, valueNamed } from "../core/text.ts";
import { readFields, splitPageFile } from "./file.ts";
import { layeredPages, type LayerMark } from "./layers.ts";
import { linkedPages, links } from "./markdown.ts";
import { readEntry } from "./stacks/entry.ts";
import { canHold, containerFieldOf } from "./standard-fields.ts";
import { type PageType, pageTypes, typeOfFolder, worldFolderName } from "./types.ts";

const forbiddenCharacters = /[\\/:*?"<>|#^[\]\u0000-\u001f]/;
const longestName = 120;

// Built once for each world, which is never changed in place: who lists each name in their contents or inventory, so that locating a page costs as much as its chain.
const holderIndexes = new WeakMap<World, Map<string, Page[]>>();

// The pages of a game system by comparable name, built once for each world read: a name costs a lookup, however many pages the system has (SYS-3).
const systemNames = new WeakMap<SystemPages, Map<string, Page>>();
// The same pages by their names in the campaign's language, each of which may name more than one, as Scudo the item and the spell (SYS-13).
const systemTitles = new WeakMap<SystemPages, Map<string, Page[]>>();

/** A page of the world: one thing with a name. It describes only itself; who has it or knows it is written on their own pages. */
export interface Page
{
    /** The file name without .md: unique in the campaign, and the target of links such as [[Name]]. */
    name: string;
    /** Given by the page's folder; undefined for a free page outside the folders of the types. */
    type?: PageType;
    /** Path from the campaign folder, with forward slashes. */
    path: string;
    /** The frontmatter. */
    fields: Record<string, unknown>;
    /** The markdown text. */
    body: string;
    /** The game system the page comes from, such as 5e: read-only, and nowhere (SYS-2). Undefined for the campaign's own pages. */
    system?: string;
    /** A system page's name in the campaign's language, from the system's translation (D-542), as Palla di fuoco for Fireball; links still use its name. */
    title?: string;
    /** A system page's other names in the campaign's language, from its translation's aliases, as Zaino da esploratore: found whole, as its title is (SYS-13). */
    titleAliases?: string[];
    /** A system page's text in the campaign's language, for who reads it (D-542); `body` stays the system's, which the sheet's features are read from. */
    translated?: string;
    /** For a system page the campaign changes with a layer, what the layer changed (SYS-11): the page stays the system's. */
    layer?: LayerMark;
}

/** Every page of a campaign, read from its world folder, and the pages of its game system. */
export interface World
{
    /** The campaign folder. */
    root: string;
    pages: Page[];
    /** Why some files could not be read as pages: the other pages still work. */
    problems: string[];
    /** The campaign's game system, when one is installed (SYS-1): its pages are found after the campaign's own. */
    system?: SystemPages;
    /** The language the campaign is played in, as a code such as it, when campaign.yaml says it. */
    language?: string;
    /** The game system's words in that language, by their English names, as Prone: Prono: an effect named with one is the system's (D-403). */
    words?: Record<string, string>;
    /** The game system campaign.yaml names when it is not installed: none of its pages can be found (SYS-1). */
    missingSystem?: string;
    /** Whether campaign.yaml names no game system yet (D-167): a link may be to a page of the one it will name. */
    noSystem?: boolean;
    /** The campaign's rigor, which formulas read as rigor (FOR-2, SPD-3). */
    rigor?: string;
    /** The campaign's layers that lie over no page of its system, from the campaign folder, as after a change of the rules' version (SYS-11). */
    strayLayers?: string[];
}

/** What a game system says of itself, as the world reads it (SYS-1, SYS-8). */
export interface SystemInfo
{
    /** The name the campaign gives it, such as 5e. */
    name: string;
    /** What it is, for messages: "the fifth edition, from the SRD 5.1". */
    title: string;
    /** The language it names its pages in, such as en. */
    language: string;
    /** The kind of each field it declares, by the name it gives (SYS-8). */
    fields: Record<string, FieldKind>;
    /** What it works out from the fields of a page (D-199, FOR-1). */
    formulas?: SystemFormulas;
    /** How the classes of a character give the rows of their tables and their features (D-219, PRO-1–PRO-3). */
    progression?: ProgressionRule;
    /** By list, the fields whose value on each item's page is a formula worked out on who lists it (PRO-5). */
    itemFormulas?: Record<string, string[]>;
    /** By list of item-formulas, the fields of each item's own page its row of the sheet shows too. */
    itemColumns?: Record<string, string[]>;
    /** By list of entries without pages, the formula each entry gives, where the list's name reads as the entry's number. */
    entryFormulas?: Record<string, Formula>;
    /** By list, the pages every character who keeps the sheet has in it without writing them, as the unarmed strike in equipped (DAT-13, D-235). */
    alwaysIn?: Record<string, string[]>;
    /** The counters that come back with a rest, by name or by a name ending in *: a page has them full until it spends them (DAT-9). */
    uses?: string[];
    /** The fields the line of the player character and the companions shows, in order (DAT-2). */
    statusLine?: { field: string; whenSet: boolean; }[];
    /** How it weighs what a character carries, which its formulas read as load (LOAD-1). */
    load?: { field: string; limit: Formula; coins?: number; weightless?: string; bundle?: string; };
    /** The unit its computed lengths are in, as ft (SPD-1). */
    lengthUnit?: string;
    /** The lists whose pages give their bonus fields to who lists them, as attuned items and feats (D-449). */
    bonusLists?: string[];
    /** By bonus list, the list its pages must be in too, as an attuned ring worn (BND-4). */
    bonusWhile?: Record<string, string>;
    /** By list whose entries are pages, the type of its pages, or section for the sections of a page (SYS-14). */
    pageLists?: Record<string, string>;
    /** The page lists of items the formulas read through the containers (SYS-15). */
    deepLists?: string[];
    /** By list of things, what a container holds, a formula on its fields, and the field of what each thing takes (LIM-3). */
    capacity?: Record<string, { most: Formula; each: string; }>;
    /** The lists that halve, ignore and double damage, which add up what the page, its bonus pages and its effects give (DMG-4). */
    damage?: { halves: string; ignores: string; doubles: string; };
    /** When one is down, at a counter's value; with forms, an effect that gives that counter with its maximum is a form (DIE-8). */
    down?: { field: string; value: number; forms?: "carry"; };
}

/** The pages of the campaign's game system, read-only (SYS-2). */
export interface SystemPages extends SystemInfo
{
    pages: Page[];
}

export interface PageMatch
{
    page: Page;
    /** The line or the field where the text was found, if not in the name. */
    excerpt?: string;
}

export interface Backlink
{
    page: Page;
    /** The fields that link to the page, and "text" when the text does. */
    places: string[];
}

/** Creates the world folder with a folder for each type of page. */
export function createWorld(root: string): void
{
    for (const folder of Object.values(pageTypes)) {
        files().makeFolder(join(root, worldFolderName, folder));
    }
}

/**
 * The pages of the campaign in `root`, and those of its game system, if one is installed: `system` says where it is and what it declares (SYS-1).
 * `language` is the campaign's; `missingSystem` the system it names that is not installed, and `noSystem` whether it names none yet, for messages.
 */
export function loadWorld(
    root: string,
    options: {
        system?: SystemInfo & { folder: string; version?: { name: string; folder: string; }; };
        language?: string;
        words?: Record<string, string>;
        missingSystem?: string;
        noSystem?: boolean;
        rigor?: string;
        /** The folder of the system's pages translated on this computer into the campaign's language (D-539), where the system has no translation of its own. */
        ownTranslations?: string;
        /** The folder of the campaign's layers over the system's pages (SYS-11), as layers/5e; without it, or when it is not there, the system's pages as they are. */
        layers?: string;
    } = {},
): World
{
    const campaign = readPages(root);
    const { system, language, words, missingSystem, noSystem, rigor, ownTranslations, layers } = options;

    if (system === undefined) {
        return frozen({ root, ...campaign, language, missingSystem, noSystem, ...(rigor === undefined ? {} : { rigor }) });
    }

    const read = (folder: string, own: string | undefined): { pages: Page[]; problems: string[]; } => translatedPages(packagePages(folder, system.name), folder, system.name, language, own);
    // A version's pages translated on this computer have a folder of their own, as their text is the version's (D-539).
    const shipped = system.version === undefined
        ? read(system.folder, ownTranslations)
        : versionPages(read(system.folder, ownTranslations), read(system.version.folder, ownTranslations === undefined ? undefined : join(ownTranslations, versionTranslations(system.version.name))));
    // The campaign's layers last, over the version and the translations, and never kept in the maps of a process: they are the campaign's.
    const layered = layers === undefined || files().files(join(layers, worldFolderName), (file) => /\.md$/i.test(file)).length === 0 ? undefined : withLayers(root, shipped, layers, system.fields);
    const systemPages = layered ?? { ...shipped, stray: [] };
    const { name, title, fields, formulas, progression, itemFormulas, itemColumns, entryFormulas, alwaysIn, uses, statusLine, load, lengthUnit, bonusLists, bonusWhile, pageLists, deepLists, capacity, damage, down } = system;
    const problems = [...campaign.problems, ...systemPages.problems];
    return frozen({
        ...(systemPages.stray.length === 0 ? {} : { strayLayers: systemPages.stray }),
        root,
        pages: campaign.pages,
        problems,
        system: {
            name,
            title,
            language: system.language,
            fields,
            formulas,
            progression,
            itemFormulas,
            itemColumns,
            entryFormulas,
            alwaysIn,
            uses,
            statusLine,
            load,
            lengthUnit,
            bonusLists,
            bonusWhile,
            pageLists,
            deepLists,
            capacity,
            damage,
            down,
            pages: systemPages.pages,
        },
        language,
        ...(words === undefined ? {} : { words }),
        ...(rigor === undefined ? {} : { rigor }),
    });
}

/**
 * The page with this name, ignoring case and Unicode normalization: the campaign's, else the game system's (SYS-3). Two pages of the campaign with that name stop the command:
 * no write may pick one of them.
 */
export function findPage(world: World, name: string): Page | undefined
{
    const found = pagesWithName(world, name);

    if (found.length > 1) {
        throw new Error(`Two pages have the same name: ${found.map((page) => page.path).join(" and ")}. Rename one of them by its path, such as rename "${found[1].path}" "a new name": names must be unique in the campaign.`);
    }

    return found[0] ?? systemPageNamed(world, name);
}

/**
 * What to do first about a name that is not found, when it may be one of the campaign's game system, such as a page: install the system the campaign names,
 * or name one (SYS-1, D-167); undefined when the campaign's system is there.
 */
export function systemFirstFix(world: World, what = "a page"): string | undefined
{
    if (world.missingSystem !== undefined) {
        return `if it is ${what} of the system ${world.missingSystem}, which is not installed, fix the system first, as the problem on campaign.yaml says`;
    }

    return world.noSystem === true ? `if it is ${what} of a game system, choose the campaign's system first, with config` : undefined;
}

/**
 * The pages of the campaign with this name, ignoring case and Unicode normalization, in the world's order: from an index built once for each world, which never
 * changes, so that following a chain costs a lookup however many pages there are (INH-16, D-194).
 */
export function pagesWithName(world: World, name: string): Page[]
{
    let names = namesByWorld.get(world);

    if (names === undefined) {
        names = new Map();

        for (const page of world.pages) {
            const key = comparableText(page.name);
            names.set(key, [...(names.get(key) ?? []), page]);
        }

        namesByWorld.set(world, names);
    }

    return names.get(comparableText(name)) ?? [];
}

const namesByWorld = new WeakMap<World, Map<string, Page[]>>();
const aliasesByWorld = new WeakMap<World, Map<string, Page[]>>();

/** The pages of the campaign with this name, else the one page with it among its aliases, as a renamed page under its old name (D-417); none when two pages share the alias. */
export function pagesWithNameOrAlias(world: World, name: string): Page[]
{
    const named = pagesWithName(world, name);
    const aliased = named.length > 0 ? [] : pagesWithAlias(world, name);
    return named.length > 0 ? named : aliased.length === 1 ? aliased : [];
}

/** The pages of the campaign, but `page`, that have `name` among their aliases. */
export function otherPagesWithAlias(world: World, page: Page, name: string): Page[]
{
    return pagesWithAlias(world, name).filter((other) => other !== page);
}

/** The page of the campaign at this path, from an index built once for each world (D-194). */
export function pageWithPath(world: World, path: string): Page | undefined
{
    let paths = pathsByWorld.get(world);

    if (paths === undefined) {
        paths = new Map(world.pages.map((page) => [page.path, page]));
        pathsByWorld.set(world, paths);
    }

    return paths.get(path);
}

const pathsByWorld = new WeakMap<World, Map<string, Page>>();

/** The pages, of the campaign or of its game system, named as this one with a note in parentheses, such as Acolyte (background) beside Acolyte (SYS-2). */
export function namesakes(world: World, page: Page): Page[]
{
    const prefix = `${comparableText(page.name)} (`;
    return [...world.pages, ...(world.system?.pages ?? [])].filter((other) => comparableText(other.name).startsWith(prefix));
}

/** The page of the campaign's game system with this name, ignoring case; undefined when there is none (SYS-3). */
export function systemPageNamed(world: World, name: string): Page | undefined
{
    if (world.system === undefined) {
        return undefined;
    }

    let names = systemNames.get(world.system);

    if (names === undefined) {
        names = new Map();

        // A package names each page once (SYS-2): were it to repeat one, the first would be read.
        for (const page of [...world.system.pages].reverse()) {
            names.set(comparableText(page.name), page);
        }

        systemNames.set(world.system, names);
    }

    return names.get(comparableText(name));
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

/** The world with a page as it is now written, in its place or added: for what depends on it, without reading every page again. */
export function withPage(world: World, before: Page | undefined, after: Page): World
{
    return { ...world, pages: [...world.pages.filter((page) => page !== before), after] };
}

/** Splits "Page", "Page#Section" or a link such as "[[Page#Section|label]]" into the page's name and the section; "Page#" gives an empty section. */
export function parsePageReference(reference: string): { name: string; section?: string; }
{
    const inner = reference.trim().replace(/^\[\[(.*)\]\]$/, "$1").replace(/\|.*$/, "");
    const hash = inner.indexOf("#");
    return hash === -1 ? { name: inner.trim() } : { name: inner.slice(0, hash).trim(), section: inner.slice(hash + 1).trim() };
}

/** " A page is given by its name, without brackets: Pugnale runico.": for a name in single brackets that names no page; empty for any other. */
export function bracketsHint(name: string): string
{
    const inner = /^\s*\[([^[\]]+)\]\s*$/.exec(name)?.[1]?.trim();
    return inner === undefined || inner === "" ? "" : ` A page is given by its name, without brackets: ${inner}.`;
}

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

/** The other pages that link to `page`, and where. */
export function backlinks(world: World, page: Page): Backlink[]
{
    const target = comparableText(page.name);
    const pointsHere = (name: string): boolean => comparableText(name) === target;
    const found: Backlink[] = [];

    for (const other of world.pages.filter((candidate) => candidate !== page)) {
        const places = Object.entries(other.fields).filter(([, value]) => linksIn(value).some(pointsHere)).map(([name]) => name);

        if (linkedPages(other.body).some(pointsHere)) {
            places.push("text");
        }

        if (places.length > 0) {
            found.push({ page: other, places });
        }
    }

    return found;
}

/**
 * Where a page is: the page that holds it, the one that holds that, and so on, climbing the containers that can hold each (CON-1, CON-3), up to a page already seen.
 * `alsoIn` lists other holders, which should not exist.
 */
export function locate(world: World, page: Page): { chain: Page[]; alsoIn: Page[]; }
{
    const chain: Page[] = [];
    let holders = validHoldersOf(world, page);
    const alsoIn = holders.slice(1);

    while (holders.length > 0 && holders[0] !== page && !chain.includes(holders[0])) {
        chain.push(holders[0]);
        holders = validHoldersOf(world, holders[0]);
    }

    return { chain, alsoIn };
}

/**
 * The containers that list a page and can hold it, itself left out, in the order of the world's pages. A page of the game system is in none (SYS-6), nor an item of the campaign
 * that an entry counts, a kind (STK-3).
 */
export function validHoldersOf(world: World, page: Page): Page[]
{
    return page.system !== undefined || isCountedItem(world, page) ? [] : holdersOf(world, page.name).filter((holder) => holder !== page && canHold(holder.type, page.type));
}

/** Whether an item of the campaign is counted by some entry of a container, as [[Lembas]] 3: a kind, which is nowhere (STK-1, STK-3). */
export function isCountedItem(world: World, page: Page): boolean
{
    let counted = countedByWorld.get(world);

    if (counted === undefined) {
        const names = world.pages.flatMap((holder) => {
            const field = containerFieldOf(holder.type);
            return field === undefined ? [] : textsIn(holder.fields[field]).flatMap((entry) => {
                const read = readEntry(entry);
                return read.shape === "stack" ? [comparableText(read.page)] : [];
            });
        });
        counted = new Set(names);
        countedByWorld.set(world, counted);
    }

    return page.system === undefined && page.type === "item" && counted.has(comparableText(page.name));
}

const countedByWorld = new WeakMap<World, Set<string>>();

/** Whether a page is a player character: a character with role pc. */
export function isPlayerCharacter(page: Page): boolean
{
    return page.type === "character" && page.fields.role === "pc";
}

/** The player characters, living and dead, in the order of the pages. */
export function playerCharacters(world: World): Page[]
{
    return world.pages.filter(isPlayerCharacter);
}

/** Whether a page is one of the player's party: their character or a companion. */
export function isPartyMember(page: Page): boolean
{
    return page.fields.role === "pc" || page.fields.role === "companion";
}

/** Whether a page is a living member of the party: a character who is the player's or a companion, and not dead. */
export function isInParty(page: Page): boolean
{
    return page.type === "character" && isPartyMember(page) && page.fields.status !== "dead";
}

/** Whether the player may see what happens to a page: their character, the companions, what they carry, the open quests (D-93). */
export function concernsPlayer(world: World, page: Page): boolean
{
    return isPartyMember(page) || (page.type === "quest" && page.fields.status === "open") || locate(world, page).chain.some(isPartyMember);
}

/** The pages whose container field, by their type, or one of their deep lists lists the page named `name`, in the order of the world's pages (CON-1, SYS-15). */
export function holdersOf(world: World, name: string): Page[]
{
    let index = holderIndexes.get(world);

    if (index === undefined) {
        index = new Map();

        for (const page of world.pages) {
            for (const listed of new Set(heldNames(page, world).map(comparableText))) {
                const holders = index.get(listed) ?? [];
                holders.push(page);
                index.set(listed, holders);
            }
        }

        holderIndexes.set(world, index);
    }

    return index.get(comparableText(name)) ?? [];
}

/**
 * The names a page lists in its container field, by its type (CON-1), and with the world in the deep lists of its system (SYS-15), but those it counts in a
 * stack, which holds no page (STK-3): none for a page that holds nothing.
 */
export function heldNames(page: Page, world?: World): string[]
{
    const own = containerFieldOf(page.type);
    const fields = world !== undefined ? holdingFields(world, page) : own === undefined ? [] : [own];
    return fields.flatMap((field) => textsIn(page.fields[field]).filter((entry) => readEntry(entry).shape !== "stack").flatMap(linkedPages));
}

/** The fields of a page that hold things: its container field, by its type (CON-1), then each deep list of the system it writes (SYS-15), as written. */
export function holdingFields(world: World, page: Page): string[]
{
    const deep = world.system?.deepLists ?? [];
    const own = containerFieldOf(page.type);
    return [...(own === undefined ? [] : [own]), ...Object.keys(page.fields).filter((field) => deep.some((list) => comparableText(list) === comparableText(field)))];
}

/** The field where a holder lists the page named `name`, the first of its holding fields that does; undefined when none does (CON-1, SYS-15). */
export function holdingField(world: World, holder: Page, name: string): string | undefined
{
    return holdingFields(world, holder).find((field) => linksIn(holder.fields[field]).some((linked) => comparableText(linked) === comparableText(name)));
}

/**
 * The page named `name`, or else the one page with `name` among its aliases; undefined when there is none. A name wins over an alias, and the campaign over its game system (SYS-3).
 * Two pages of the campaign with that name or alias stop the command.
 */
export function pageNamed(world: World, name: string): Page | undefined
{
    const page = findPage(world, name);

    if (page !== undefined) {
        return page;
    }

    const aliased = pagesWithAlias(world, name);

    if (aliased.length > 1) {
        throw new Error(`${name} is an alias of ${aliased.map((other) => other.name).join(" and ")}: give the page's own name.`);
    }

    return aliased[0] ?? withAlias(world.system?.pages ?? [], name)[0];
}

/**
 * The page a command is given by a name (SYS-13): by its name or an alias, as pageNamed finds it; else a page of the game system by the whole of its name in the
 * campaign's language, among those `fits` takes. Two by that name stop the command, which names them by their own names: the engine never picks one.
 */
export function pageCalled(world: World, name: string, fits: (page: Page) => boolean = () => true): Page | undefined
{
    const page = pageNamed(world, name);

    if (page !== undefined) {
        return page;
    }

    const titled = systemPagesTitled(world, name).filter(fits);

    if (titled.length > 1) {
        throw new Error(titledMessage(name, titled));
    }

    return titled[0];
}

/** The pages of the game system whose name in the campaign's language is the whole of `title`, ignoring case and accents (SYS-13, D-542); never a link's target. */
export function systemPagesTitled(world: World, title: string): Page[]
{
    if (world.system === undefined) {
        return [];
    }

    let titles = systemTitles.get(world.system);

    if (titles === undefined) {
        titles = new Map();

        for (const page of world.system.pages) {
            for (const key of new Set(titlesOf(page).map(comparableText))) {
                titles.set(key, [...(titles.get(key) ?? []), page]);
            }
        }

        systemTitles.set(world.system, titles);
    }

    return titles.get(comparableText(title.trim())) ?? [];
}

/** A system page's names in the campaign's language: its title, then the aliases its translation gives; none for a page without a translation. */
export function titlesOf(page: Page): string[]
{
    return page.title === undefined ? [] : [page.title, ...(page.titleAliases ?? [])];
}

/** "Scudo is the name in the campaign's language of the item Shield and the topic Shield (spell): give the one meant by its own name, such as Shield." */
export function titledMessage(name: string, pages: Page[]): string
{
    return `${name.trim()} is the name in the campaign's language of ${typedNames(pages)}: give the one meant by its own name, such as ${pages[0]?.name ?? name.trim()}.`;
}

/** "the item Shield and the topic Shield (spell)": pages by their types and names, for a message that names more than one. */
export function typedNames(pages: Page[]): string
{
    const listed = pages.map((page) => `the ${page.type ?? "page"} ${page.name}`);
    return listed.length < 2 ? (listed[0] ?? "") : `${listed.slice(0, -1).join(", ")} and ${listed.at(-1) ?? ""}`;
}

/** The pages that a field's value links to. */
export function linksIn(value: unknown): string[]
{
    return textsIn(value).flatMap(linkedPages);
}

/** Every text in a field value: the value itself, or the texts in a list or a map. */
export function textsIn(value: unknown): string[]
{
    if (typeof value === "string") {
        return [value];
    }

    if (Array.isArray(value)) {
        return value.flatMap(textsIn);
    }

    if (value !== null && typeof value === "object") {
        return Object.values(value).flatMap(textsIn);
    }

    return [];
}

/** Page names become file names and link targets, so some characters are not allowed. */
export function checkPageName(name: string): void
{
    if (name === "" || name.length > longestName || name.trim() !== name || name.endsWith(".") || forbiddenCharacters.test(name)) {
        throw new Error(`"${name}" cannot be a page name. Names become file names and links: at most ${longestName} characters, without \\ / : * ? " < > | # ^ [ ], line breaks, spaces at the ends or a final dot.`);
    }

    if (isReservedName(name)) {
        throw new Error(`"${name}" cannot be a page name: Windows keeps it for a device, as CON, NUL or COM1. Give it another name, as "${name} (place)".`);
    }

    // A name that ends as a file does, as Bruna.md or Mappa.png, makes a page no link reaches (LNK-1).
    if (links(`[[${name}]]`)[0]?.page !== name) {
        const ending = /\.[a-z0-9]+$/i.test(name);
        const remedy = ending ? `Give the name without its file ending, as "${name.replace(/\.[a-z0-9]+$/i, "")}".` : "Give the name without ` or %%, which make code and comments.";
        throw new Error(`"${name}" cannot be a page name: a link to it would not reach it. ${remedy}`);
    }
}

/** Reads one page file of the campaign in `root`, once in a call (D-194). */
export function readPage(root: string, fullPath: string): Page
{
    const page = files().read(fullPath, `page ${resolve(root)}`, (text) => pageOf(root, fullPath, text));

    if (page === undefined) {
        throw new Error(`ENOENT: no such file or directory, open '${fullPath}'`);
    }

    return page;
}

/** The page whose file in a folder's world/ is named `name`, with the type its folder gives, found by the file's name alone without reading the pages: enough to say that a page is there. */
export function pageFileNamed(root: string, name: string): { name: string; type?: PageType; } | undefined
{
    const worldPath = join(root, worldFolderName);
    const wanted = comparableText(name.trim());
    const file = files().files(worldPath, (candidate) => /\.md$/i.test(candidate) && comparableText(candidate.slice(0, -3)) === wanted)[0];
    return file === undefined ? undefined : { name: basename(file).slice(0, -3), type: typeOfFolder(relative(worldPath, file).split(sep)[0]) };
}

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

/** The page a file's text would make at a path from the campaign's folder, as world/items/Name.md: for pages still to write, as an adventure's (CON-13). */
export function pageFromText(path: string, text: string): Page
{
    const parts = path.split("/");
    const file = splitPageFile(text);
    return {
        name: basename(path).replace(/\.md$/i, "").normalize("NFC"),
        type: parts.length > 2 ? typeOfFolder(parts[1]) : undefined,
        path,
        fields: readFields(file.frontmatter, path),
        body: file.body,
    };
}

/** The page that the text of a file in `root` writes. */
function pageOf(root: string, fullPath: string, text: string): Page
{
    return pageFromText(relative(root, fullPath).split(sep).join("/"), text);
}

/**
 * The pages of a game system, read once in a process: they ship with the package and are read-only, so a running server keeps those it started with, as a
 * change to a system asks for a reconnection (D-194).
 */
function packagePages(folder: string, system: string): { pages: Page[]; problems: string[]; }
{
    const key = `${folder}|${system}`;
    const known = packages.get(key) ?? readPages(folder, system);
    packages.set(key, known);
    return known;
}

const packages = new Map<string, { pages: Page[]; problems: string[]; }>();

/**
 * A system's pages with their text and their name in the campaign's language beside their own, where the system has a translation of them in it, by the same
 * path under translations/<language> (D-542); their fields and text stay, which the engine reads. Read once in a process, as the pages are. Where the system
 * has none, those translated on this computer (D-539), each while the text it was made from is the page's: read through the store, as they grow.
 */
function translatedPages(read: { pages: Page[]; problems: string[]; }, folder: string, system: string, language: string | undefined, own: string | undefined): { pages: Page[]; problems: string[]; }
{
    const translations = translationFolder(folder, language);

    if (translations === undefined) {
        return own === undefined ? read : withTranslations(read, readPages(own, system), true);
    }

    const key = `${translations}|${system}`;
    const known = translated.get(key) ?? withTranslations(read, readPages(translations, system), false);
    translated.set(key, known);
    return known;
}

const translated = new Map<string, { pages: Page[]; problems: string[]; }>();

function withTranslations(read: { pages: Page[]; problems: string[]; }, translations: { pages: Page[]; problems: string[]; }, printed: boolean): { pages: Page[]; problems: string[]; }
{
    const byPath = new Map(translations.pages.map((page) => [page.path, page]));
    const pages = read.pages.map((page) => {
        const found = byPath.get(page.path);
        // A translation made on this computer from a text the system has since changed is no longer the page's.
        const other = printed && found?.fields.source !== textPrint(page.body) ? undefined : found;
        const title = typeof other?.fields.name === "string" && other.fields.name.trim() !== "" ? other.fields.name.trim() : undefined;
        const aliases = title === undefined ? [] : textsIn(other?.fields.aliases).map((alias) => alias.trim()).filter((alias) => alias !== "");
        return other === undefined ? page : frozen({ ...page, translated: other.body, ...(title === undefined ? {} : { title }), ...(aliases.length === 0 ? {} : { titleAliases: aliases }) });
    });
    // A file of this computer's that does not read is no problem of the campaign's: the page is translated again, over it.
    return { pages, problems: printed ? read.problems : [...read.problems, ...translations.problems] };
}

/** Where a version's pages translated on this computer are, under the folder of the language's (D-539). */
export function versionTranslations(version: string): string
{
    return join("versions", version);
}

/** A system's pages with those of the version of its rules over them (VER-3): a page of the version takes the place of a common one with its name. */
function versionPages(common: { pages: Page[]; problems: string[]; }, version: { pages: Page[]; problems: string[]; }): { pages: Page[]; problems: string[]; }
{
    const names = new Set(version.pages.map((page) => comparableText(page.name)));
    const pages = [...common.pages.filter((page) => !names.has(comparableText(page.name))), ...version.pages].sort((first, second) => (first.path < second.path ? -1 : 1));
    return { pages, problems: [...common.problems, ...version.problems] };
}

/** A system's pages with the campaign's layers in `folder` over them (SYS-11); a layer that does not read is a problem, and the page stays the system's. */
function withLayers(root: string, read: { pages: Page[]; problems: string[]; }, folder: string, declared: Record<string, FieldKind>): { pages: Page[]; problems: string[]; stray: string[]; }
{
    const prefix = relative(root, folder).split(sep).join("/");
    const layers = readPages(folder);
    const { pages, stray } = layeredPages(read.pages, layers.pages, prefix, declared);
    return { pages, problems: [...read.problems, ...layers.problems.map((problem) => `A layer in ${prefix}: ${problem}`)], stray };
}

/** The pages of a folder's world/, each marked with the game system it comes from, if any; a file that cannot be read is a problem, and the others still work. */
function readPages(root: string, system?: string): { pages: Page[]; problems: string[]; }
{
    const pages: Page[] = [];
    const problems: string[] = [];

    for (const file of files().files(join(root, worldFolderName), (name) => /\.md$/i.test(name))) {
        try {
            const page = readPage(root, file);
            pages.push(system === undefined ? page : frozen({ ...page, system }));
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            problems.push(system === undefined ? message : `The system ${system}: ${message}`);
        }
    }

    pages.sort((first, second) => (first.path < second.path ? -1 : 1));
    return { pages, problems };
}

/** The pages of the campaign that have `name` among their aliases, in the world's order: from an index built once for each world, as pagesWithName's. */
function pagesWithAlias(world: World, name: string): Page[]
{
    let aliases = aliasesByWorld.get(world);

    if (aliases === undefined) {
        aliases = new Map();

        for (const page of world.pages) {
            for (const key of new Set(textsIn(page.fields.aliases).map((alias) => comparableText(alias.trim())))) {
                aliases.set(key, [...(aliases.get(key) ?? []), page]);
            }
        }

        aliasesByWorld.set(world, aliases);
    }

    return aliases.get(comparableText(name.trim())) ?? [];
}

/** The pages that have `name` among their aliases. */
function withAlias(pages: Page[], name: string): Page[]
{
    return pages.filter((candidate) => textsIn(candidate.fields.aliases).some((alias) => comparableText(alias.trim()) === comparableText(name.trim())));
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
