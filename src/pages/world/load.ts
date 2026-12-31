import { join, relative, sep } from "node:path";
import type { FieldKind } from "../../core/field-kind.ts";
import { translationFolder } from "../../core/files.ts";
import { frozen } from "../../core/frozen.ts";
import { files } from "../../core/store.ts";
import { comparableText, textPrint } from "../../core/text.ts";
import { layeredPages } from "../layers.ts";
import { pageTypes, worldFolderName } from "../types.ts";
import { textsIn } from "./links.ts";
import { readPages } from "./read.ts";
import type { Page, SystemInfo, World } from "./types.ts";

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
    const layered = layers === undefined || files().files(join(layers, worldFolderName), (file) => /\.md$/i.test(file)).length === 0 ? undefined : withLayers(root, shipped, layers, system.fields, words);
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

/** The world with a page as it is now written, in its place or added: for what depends on it, without reading every page again. */
export function withPage(world: World, before: Page | undefined, after: Page): World
{
    return { ...world, pages: [...world.pages.filter((page) => page !== before), after] };
}

/** Where a version's pages translated on this computer are, under the folder of the language's (D-539). */
export function versionTranslations(version: string): string
{
    return join("versions", version);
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

/** A system's pages with those of the version of its rules over them (VER-3): a page of the version takes the place of a common one with its name. */
function versionPages(common: { pages: Page[]; problems: string[]; }, version: { pages: Page[]; problems: string[]; }): { pages: Page[]; problems: string[]; }
{
    const names = new Set(version.pages.map((page) => comparableText(page.name)));
    const pages = [...common.pages.filter((page) => !names.has(comparableText(page.name))), ...version.pages].sort((first, second) => (first.path < second.path ? -1 : 1));
    return { pages, problems: [...common.problems, ...version.problems] };
}

/** A system's pages with the campaign's layers in `folder` over them (SYS-11); a layer that does not read is a problem, and the page stays the system's. */
function withLayers(root: string, read: { pages: Page[]; problems: string[]; }, folder: string, declared: Record<string, FieldKind>, words: Record<string, string> | undefined): { pages: Page[]; problems: string[]; stray: string[]; }
{
    const prefix = relative(root, folder).split(sep).join("/");
    const layers = readPages(folder);
    const { pages, stray } = layeredPages(read.pages, layers.pages, prefix, declared, words);
    return { pages, problems: [...read.problems, ...layers.problems.map((problem) => `A layer in ${prefix}: ${problem}`)], stray };
}
