// Packages of data alone: an adventure, a theme, an avatar or a language, from an https link, a .zip or a folder of this computer, read once into its files and told by
// the file at its top. No npm and no code, so no player's yes; packages with code come from npm.
import { basename, join, relative, resolve, sep } from "node:path";
import { parse } from "yaml";
import { largestAdventure, manifestFileName, readAdventureEntries } from "../../adventures/index.ts";
import { avatarFileName } from "../../avatars/index.ts";
import { packageEntries, type PackageEntry, topFile, unzipFiles, zipListing } from "../../core/archive.ts";
import type { Context } from "../../core/context.ts";
import { DownloadAway, DownloadRefused } from "../../core/download.ts";
import { filesIn } from "../../core/files.ts";
import { Refusal } from "../../core/refusal.ts";
import { files } from "../../core/store.ts";
import { getVersion, newerEngineAsked } from "../../core/version.ts";
import { languageFileName } from "../../languages/index.ts";
import { themeFileName } from "../../themes/index.ts";
import { installAdventure } from "../shared/books/adventures.ts";
import { largestDataZip } from "../shared/packages/unpacked.ts";
import { avatarInstalled } from "./avatar.ts";
import { dataLanguageInstalled } from "./language.ts";
import type { PackageResult } from "./result.ts";
import { answerSetup } from "./setup.ts";
import { themeInstalled } from "./theme.ts";

/** What a package of data alone is, by the file at its top. */
export type DataKind = "adventure" | "theme" | "avatar" | "language";

/** A package of data alone, read whole: what it is, what it was given as, and its files from its top. */
export interface DataPackage
{
    kind: DataKind;
    label: string;
    /** Where it came from, as a later update must: a GitHub repository's link, another link, a .zip's or a folder's path. */
    source: string;
    entries: PackageEntry[];
}

// The file at the top of each kind, the first found telling what it is.
const topFiles: Record<DataKind, string> = { adventure: manifestFileName, theme: themeFileName, avatar: avatarFileName, language: languageFileName };
// The documents a master imports, never a package: their pages are written by the master (D-483 (10)).
const documentPattern = /\.(pdf|docx?|odt|rtf|txt|md|epub)$/i;

/**
 * Whether what was given to package install is a package of data alone: a .zip, an https link, or a folder with adventure.yaml, theme.yaml, avatar.yaml or language.yaml
 * and no package.json for RPG Engine, which npm installs; a document says it is imported instead.
 */
export function isDataSpec(spec: string): boolean
{
    if (documentPattern.test(spec)) {
        throw new Refusal(
            `${spec} is a document, not a package: make an adventure from it with import; package install takes only what has adventure.yaml, theme.yaml, avatar.yaml or language.yaml. Nothing changed.`,
            "document",
            { name: spec },
        );
    }

    if (/\.zip$/i.test(spec) || /^https:\/\//i.test(spec)) {
        return true;
    }

    const folder = resolve(spec);
    const has = (name: string): boolean => files().exists(join(folder, name));
    return has(manifestFileName) || has(themeFileName) || has(avatarFileName) || (has(languageFileName) && !isNpmPackage(folder));
}

/** The package of data a .zip, a folder or an https link gives: a GitHub repository is read as the zip of its default branch, or of the branch or tag its link names. */
export async function readDataSpec(spec: string, context: Context): Promise<DataPackage>
{
    if (/^https:\/\//i.test(spec)) {
        if (context.download === undefined) {
            throw new Error("Only the game's server and the command line download a package: give a .zip or a folder of this computer.");
        }

        const repository = gitHubRepository(spec);
        // Its kind is known only once it is read: the most an adventure may weigh, and a theme's, an avatar's or a language's .zip refused before it is unpacked.
        const bytes = await context.download(repository?.zip ?? spec, largestAdventure, context.signal).catch((error: unknown) => {
            throw linkRefusal(spec, error);
        });
        // A link to one commit stays whole as where it came from: GitHub serves a fork's commit under the repository it was forked from.
        return zipDataPackage(bytes, spec, repository === undefined || namesCommit(spec) ? spec.trim() : repository.link);
    }

    const path = resolve(spec);

    if (/\.zip$/i.test(spec)) {
        const bytes = files().bytes(path);

        if (bytes === undefined) {
            throw new Refusal(`There is no file ${path}: give the path of the package's .zip. Nothing changed.`, "not-on-computer", { name: path });
        }

        return zipDataPackage(bytes, basename(path), path);
    }

    const found = filesIn(path, () => true).map((one): [string, Uint8Array] => [relative(path, one).split(sep).join("/"), files().bytes(one) ?? new Uint8Array()]);
    return { ...dataPackageOf(path, found), source: path };
}

/** Why a link gave no package, with a code for the page where nothing is there, or the site or the network is away; any other error as it came. */
function linkRefusal(link: string, error: unknown): unknown
{
    const missing = error instanceof DownloadRefused && [404, 410].includes(error.status);
    return error instanceof DownloadRefused || error instanceof DownloadAway ? new Refusal(error.message, missing ? "link-missing" : "link-away", { name: link }) : error;
}

/** Whether a GitHub link names one commit, by its hash, after /tree/. */
function namesCommit(link: string): boolean
{
    return /\/tree\/[0-9a-f]{7,40}\/?(?:[#?].*)?$/i.test(link.trim());
}

/**
 * A GitHub repository's link, as the catalog gives it, and the address of its zip: of its default branch, or of the branch or tag after /tree/, each part of
 * the name written as an address writes it. Undefined for a link that is not a repository's.
 */
export function gitHubRepository(link: string): { link: string; zip: string; } | undefined
{
    const found = /^https:\/\/github\.com\/([^/#?]+)\/([^/#?]+?)(?:\.git)?(?:\/tree\/([^#?]+?))?\/?(?:[#?].*)?$/i.exec(link.trim());

    if (found === null) {
        return undefined;
    }

    const part = (text: string): string => encodeURIComponent(plainPart(text));
    const reference = found[3] === undefined ? "HEAD" : found[3].split("/").map(part).join("/");
    return { link: `https://github.com/${found[1]}/${found[2]}`, zip: `https://codeload.github.com/${part(found[1])}/${part(found[2])}/zip/${reference}` };
}

/**
 * The package of data a .zip holds, at its top or inside one folder there, as GitHub zips a repository; it throws, saying why, when it is refused. Its names are
 * read first: a theme's, an avatar's or a language's .zip that unpacks to more than they may is refused before any file is unpacked.
 */
export function zipDataPackage(bytes: Uint8Array, label: string, source: string): DataPackage
{
    const listed = zipListing(bytes, label);
    const { kind } = dataPackageOf(label, listed.map(([name]): [string, Uint8Array] => [name, new Uint8Array()]));
    const unpacks = listed.reduce((total, [, size]) => total + size, 0);

    if (kind !== "adventure" && Math.max(unpacks, bytes.length) > largestDataZip) {
        const why = `its .zip unpacks to ${Math.ceil(Math.max(unpacks, bytes.length) / 1024 / 1024)} MB, more than the ${largestDataZip / 1024 / 1024} MB ${article(kind)} may`;
        throw new Refusal(`${label} cannot be used: ${why}. Nothing changed.`, `${kind}-refused`, { name: label, why });
    }

    return { ...dataPackageOf(label, unzipFiles(bytes, label, kind === "adventure" ? largestAdventure : largestDataZip, article(kind))), source };
}

/** Installs a package of data alone, as the file at its top says it is: an adventure in the campaign, a theme, an avatar or a language for every campaign on this computer. */
export async function installDataPackage(root: string, context: Context, data: DataPackage, from: string): Promise<PackageResult>
{
    checkEngine(data);

    if (data.kind === "adventure") {
        const installed = installAdventure(root, context, readAdventureEntries(data.label, data.entries), from);
        const setup = await answerSetup(root, context, installed.manifest);
        return { kind: "adventure-installed", ...installed, ...(setup === undefined ? {} : { setup }) };
    }

    return data.kind === "theme" ? themeInstalled(root, context, data) : data.kind === "avatar" ? avatarInstalled(root, context, data) : await dataLanguageInstalled(root, context, data);
}

/** Installs the theme of a GitHub repository, as package install does with its link: refused, saying why, when the repository holds no theme. */
export async function themeFromLink(root: string, context: Context, link: string): Promise<PackageResult>
{
    const data = await readDataSpec(link, context);

    if (data.kind !== "theme") {
        throw new Refusal(`${link} has no ${themeFileName} at its top: it is no theme. Nothing changed.`, "not-theme", { name: link });
    }

    checkEngine(data);
    return themeInstalled(root, context, data);
}

/** Installs the avatar of a GitHub repository, as package install does with its link: refused, saying why, when the repository holds no avatar. */
export async function avatarFromLink(root: string, context: Context, link: string): Promise<PackageResult>
{
    const data = await readDataSpec(link, context);

    if (data.kind !== "avatar") {
        throw new Refusal(`${link} has no ${avatarFileName} at its top: it is no avatar. Nothing changed.`, "not-avatar", { name: link });
    }

    checkEngine(data);
    return avatarInstalled(root, context, data);
}

/**
 * Refuses an adventure, a theme, an avatar or a language whose file at its top asks a newer rpg-engine than this one, read loosely before any check, so that one with keys this engine
 * does not know yet says what it needs, as an npm package made for a newer API does.
 */
export function checkEngine(data: DataPackage): void
{
    const read = looseTopFile(data);
    const engine = newerEngineAsked(read?.engine);

    if (engine === undefined) {
        return;
    }

    // An adventure's name is its title.
    const name = [read?.title, read?.name].find((one): one is string => typeof one === "string" && one.trim() !== "") ?? data.label;
    const version = typeof read?.version === "string" || typeof read?.version === "number" ? String(read.version) : "";
    throw new Refusal(
        `${
            [name, version].filter((part) => part !== "").join(" ")
        } needs rpg-engine ${engine} or newer; this is ${getVersion()}. The player updates RPG Engine on the dashboard's Packages page, never you; then add it again. Nothing changed.`,
        "engine-too-old",
        { name, version, engine },
    );
}

/** The file at a package's top, read as YAML without any check; undefined when it does not read, which the checks of its kind then say. */
function looseTopFile(data: DataPackage): { title?: unknown; name?: unknown; version?: unknown; engine?: unknown; } | undefined
{
    const bytes = topFile(data.entries, topFiles[data.kind])?.[1];

    try {
        return bytes === undefined ? undefined : (parse(new TextDecoder().decode(bytes)) as { title?: unknown; name?: unknown; version?: unknown; engine?: unknown; } | null) ?? undefined;
    } catch {
        return undefined;
    }
}

/** A part of an address as written, its %20 and such read back: a link copied from a browser or typed by hand gives the same. */
function plainPart(text: string): string
{
    try {
        return decodeURIComponent(text);
    } catch {
        return text;
    }
}

/** "an adventure", "a theme": a kind of package with its article. */
function article(kind: DataKind): string
{
    return `${/^[aeiou]/.test(kind) ? "an" : "a"} ${kind}`;
}

/** A package's files, their paths checked, told by the file at their top; refused when none of them is there. */
function dataPackageOf(label: string, found: [string, Uint8Array][]): Omit<DataPackage, "source">
{
    const entries = packageEntries(label, found, "the package", Object.values(topFiles));
    const kind = (Object.keys(topFiles) as DataKind[]).find((one) => topFile(entries, topFiles[one]) !== undefined);

    if (kind === undefined) {
        throw new Refusal(
            `${label} has no ${Object.values(topFiles).join(", ")} at its top: it is no adventure, theme, avatar or language. A document or a folder of notes is imported by the master, `
                + "who writes its pages. Nothing changed.",
            "not-package",
            { name: label },
        );
    }

    return { kind, label, entries };
}

/** Whether a folder is a package for npm: its package.json says what it is for RPG Engine. */
function isNpmPackage(folder: string): boolean
{
    try {
        return Object.hasOwn(JSON.parse(files().text(join(folder, "package.json")) ?? "{}") as object, "rpg-engine");
    } catch {
        return false;
    }
}
