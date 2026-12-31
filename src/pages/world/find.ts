import { rememberedByObject } from "../../core/memo.ts";
import { comparableText, groupedByName } from "../../core/text.ts";
import { textsIn } from "./links.ts";
import type { Page, SystemPages, World } from "./types.ts";

// The indexes, built once for each world, which is never changed in place, and for each system read: a name costs a lookup, however many pages there are.
const namesOf = rememberedByObject((world: World) => groupedByName(world.pages, (page) => [page.name]));
const aliasesOf = rememberedByObject((world: World) => groupedByName(world.pages, (page) => textsIn(page.fields.aliases).map((alias) => alias.trim())));
const pathsOf = rememberedByObject((world: World) => new Map(world.pages.map((page) => [page.path, page])));

// The pages of a game system by name (SYS-3): a package names each page once (SYS-2), and were it to repeat one, the first would be read.
const systemNamesOf = rememberedByObject((system: SystemPages) => groupedByName(system.pages, (page) => [page.name]));
// The same pages by their names in the campaign's language, each of which may name more than one, as Scudo the item and the spell (SYS-13).
const systemTitlesOf = rememberedByObject((system: SystemPages) => groupedByName(system.pages, titlesOf));

/**
 * The page with this name, ignoring case and Unicode normalization: the campaign's, else the game system's (SYS-3). Two pages of the campaign with that name stop the command:
 * no write may pick one of them.
 */
export function findPage(world: World, name: string): Page | undefined
{
    const found = pagesWithName(world, name);

    if (found.length > 1) {
        throw new Error(sharedNameMessage(found));
    }

    return found[0] ?? systemPageNamed(world, name);
}

/** What to say of pages of the campaign that share a name: where they are, and how to rename one. */
export function sharedNameMessage(pages: Page[]): string
{
    return `Two pages have the same name: ${pages.map((page) => page.path).join(" and ")}. Rename one of them by its path, such as rename "${pages[1].path}" "a new name": names must be unique in the campaign.`;
}

/** The names, a page's own or an alias, that more than one of these pages answers to, each with its pages: an adventure with one installs nowhere (ADV-2). */
export function sharedNames<Named extends Pick<Page, "name" | "fields">>(pages: Named[]): { name: string; pages: Named[]; }[]
{
    const names = (page: Named): string[] => [page.name, ...textsIn(page.fields.aliases).map((alias) => alias.trim()).filter((alias) => alias !== "")];
    return [...groupedByName(pages, names)].filter(([, sharing]) => sharing.length > 1).map(([key, sharing]) => ({
        name: names(sharing[0]).find((name) => comparableText(name) === key) ?? key,
        pages: sharing,
    }));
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
    return namesOf(world).get(comparableText(name)) ?? [];
}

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
    return pathsOf(world).get(path);
}

/** The pages, of the campaign or of its game system, named as this one with a note in parentheses, such as Acolyte (background) beside Acolyte (SYS-2). */
export function namesakes(world: World, page: Page): Page[]
{
    const prefix = `${comparableText(page.name)} (`;
    return [...world.pages, ...(world.system?.pages ?? [])].filter((other) => comparableText(other.name).startsWith(prefix));
}

/** The page of the campaign's game system with this name, ignoring case; undefined when there is none (SYS-3). */
export function systemPageNamed(world: World, name: string): Page | undefined
{
    return world.system === undefined ? undefined : systemNamesOf(world.system).get(comparableText(name))?.[0];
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
    return world.system === undefined ? [] : systemTitlesOf(world.system).get(comparableText(title.trim())) ?? [];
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

/** The pages of the campaign that have `name` among their aliases, in the world's order: from an index built once for each world, as pagesWithName's. */
function pagesWithAlias(world: World, name: string): Page[]
{
    return aliasesOf(world).get(comparableText(name.trim())) ?? [];
}

/** The pages that have `name` among their aliases. */
function withAlias(pages: Page[], name: string): Page[]
{
    return pages.filter((candidate) => textsIn(candidate.fields.aliases).some((alias) => comparableText(alias.trim()) === comparableText(name.trim())));
}
