// The catalog of the packages one may add (D-485, D-486): what npm has for this rpg-engine, extensions, game systems and languages, and the packages of data
// alone GitHub has by their topic, adventures, themes, avatars and languages, each with what the player needs to trust it and whether it is here already.
import { join } from "node:path";
import { parse } from "yaml";
import { type AdventureManifest, readManifest } from "../../../adventures/index.ts";
import type { InstalledAvatar } from "../../../avatars/index.ts";
import type { CampaignKind } from "../../../core/campaign-kinds.ts";
import type { Context, PackageInfo } from "../../../core/context.ts";
import { DownloadRefused } from "../../../core/download.ts";
import { ourSystems, readsApi } from "../../../core/packages/declarations.ts";
import { files } from "../../../core/store.ts";
import { comparableText } from "../../../core/text.ts";
import { isNewerVersion, newerEngineAsked } from "../../../core/version.ts";
import { extensionWords, findExtension, installedExtensions, readExtension, shortName, wordIn } from "../../../extensions/index.ts";
import { installedLanguages, type LanguagePack } from "../../../languages/index.ts";
import { isVerified, type PackageOrigin, packageOrigin } from "../../../packages/index.ts";
import { systemFolders } from "../../../systems/index.ts";
import { type InstalledTheme, previewMapped, type ThemePreview } from "../../../themes/index.ts";
import { type InstalledAdventure, installedAdventures } from "../books/adventures.ts";
import { avatarsHere, isDataLanguage, isSameSource, languageFolders, themesHere, unpackedSource } from "./unpacked.ts";

/** The kinds of packages the catalog lists. */
export type CatalogKind = "system" | "adventure" | "extension" | "language" | "theme" | "avatar";

/** A package one may add, as the page lists it (D-486 (3)). */
export interface CatalogEntry extends PackageOrigin
{
    kind: CatalogKind;
    title: string;
    description?: string;
    version?: string;
    /** Whether it brings code that runs, which asks the player's yes in a window of their computer when it is not ours (D-478). */
    code: boolean;
    /** What the player adds it by: an npm name or a GitHub link. */
    source: string;
    /** The version here, when it is installed; empty for a theme installed without one. */
    installed?: string;
    update: boolean;
    /** Its latest version, when it needs a newer rpg-engine than this one, which version offers the newest it reads (D-515 (2)): with the first engine that reads it. */
    newer?: { version: string; engine?: string; };
    /** The game system an extension is made for, as its package.json says (D-548), or an adventure needs. */
    system?: string;
    /** An adventure's levels, length and language, as its adventure.yaml says; a language's code. */
    levels?: string;
    length?: string;
    language?: string;
    stars?: number;
    /** A theme's preview by mode, when its theme.yaml names one (D-640): the dashboard's addresses, which read it from the repository. */
    preview?: ThemePreview;
}

/** The catalog, and the source that did not answer, if any: the rest is listed all the same. */
export interface Catalog
{
    entries: CatalogEntry[];
    /** `githubAgain`, when GitHub asked to wait, is when it may be searched again, in ms since 1970: meanwhile its packages are those it listed last time. */
    failed: { npm?: string; github?: string; githubAgain?: number; };
}

/** What GitHub listed, each repository with the file at its top, and when it may be searched again if it asked to wait: the server keeps it between catalogs. */
export interface GithubRead
{
    found: GithubFound[];
    again?: number;
}

interface GithubFound
{
    kind: GithubTopic["kind"];
    repository: Repository;
    text: string;
}

/** A game system one may install for a campaign (D-513 (1)): its name, as package install takes it, what it is, and whether it is ours. */
interface InstallableSystem
{
    name: string;
    title: string;
    verified: boolean;
}

// How long the setup waits for npm before it offers ours alone.
const systemsWait = 5000;

/** The game systems npm has that this computer has not, ours first, with ours from the engine's list beside them, npm answering in time or not (D-513 (1)). */
async function installableSystems(context: Context): Promise<InstallableSystem[]>
{
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<{ failed: string; }>((done) => (timer = setTimeout(() => done({ failed: "npm took too long" }), systemsWait)));
    const searched = context.packages === undefined ? { failed: "no npm here" } : await Promise.race([context.packages.search().catch(() => ({ failed: "npm failed" })), late]);
    clearTimeout(timer);
    const npm = "failed" in searched ? [] : searched.filter((one) => one.kind === "system" && readsApi(one.api, "system"));
    // Ours by their name alone, as package install takes it; another's by its npm name.
    const found = npm.map((one): InstallableSystem => {
        const title = ourSystems.find((system) => system.package === one.name)?.title ?? one.description ?? shortName(one.name);
        return isVerified(one.name, false)
            ? { name: shortName(one.name).replace(/^system-/, ""), title, verified: true }
            : { name: one.name.startsWith("@") ? one.name : `npm:${one.name}`, title, verified: false };
    });
    const installedName = (system: InstallableSystem): string => comparableText(shortName(system.name.replace(/^npm:/, "")).replace(/^system-/, ""));
    // Ours from the engine's list always, as npm's search may not find one yet; npm's own entry first, by name.
    const engines = ourSystems.map((ours): InstallableSystem => ({ name: ours.name, title: ours.title, verified: true }));
    const listed = [...found, ...engines.filter((ours) => !found.some((one) => one.verified && installedName(one) === installedName(ours)))];
    const here = systemFolders(context.systemFolders).map((one) => comparableText(one.name));
    return listed.filter((system) => !here.includes(installedName(system))).sort((first, second) => Number(second.verified) - Number(first.verified) || first.name.localeCompare(second.name));
}

/**
 * The line of status before a game system is chosen: those this computer can install, and how (D-513 (1)), for the player or, in a campaign for writing, the
 * author (D-627); undefined when there are none.
 */
export async function installableSystemsLine(context: Context, kind: CampaignKind = "game"): Promise<string | undefined>
{
    const installable = await installableSystems(context);

    if (installable.length === 0) {
        return undefined;
    }

    const listed = installable.map((one) => `${one.name} (${one.title}${one.verified ? "" : ", not verified"})`).join(", ");
    return kind === "writing"
        ? `Game systems to install, if the author wants one: ${listed}. Install the one chosen with package install and its name, then set it with config system.`
        : `Game systems to install, if the player wants one: ${listed}. `
            + "Install the one chosen with package install and its name, then set it with config system: the campaign keeps it once it has a player character.";
}

/** The topic a GitHub repository carries to be found, by the kind of package of data alone it is (D-485 (4)), and the file at its top that says what it is. */
const githubTopics = [
    { kind: "adventure", topic: "rpg-engine-adventure", file: "adventure.yaml" },
    { kind: "theme", topic: "rpg-engine-theme", file: "theme.yaml" },
    { kind: "avatar", topic: "rpg-engine-avatar", file: "avatar.yaml" },
    { kind: "language", topic: "rpg-engine-language", file: "language.yaml" },
] as const;

type GithubTopic = (typeof githubTopics)[number];

// How many repositories of each topic are read, each with the file at its top: GitHub answers a search without a login only so many times an hour.
const mostRepositories = 20;
const kinds = new Set<string>(["system", "extension", "language"]);

/**
 * What npm and GitHub offer now, ours first, then by title; each source asked once, side by side. `last` is what GitHub listed the time before, which stands
 * while GitHub asks to wait; the GitHub read comes back to be kept for the next time.
 */
export async function catalog(root: string, context: Context, last: GithubRead = { found: [] }): Promise<{ catalog: Catalog; github: GithubRead; }>
{
    const here: Here = { adventures: installedAdventures(root), themes: themesHere(context), avatars: avatarsHere(context), languages: installedLanguages(languageFolders(context)).filter((one) => isDataLanguage(context, one)) };
    const [npm, github] = await Promise.all([npmEntries(context), githubEntries(here, context, last, githubTopics)]);
    const entries = [...npm.entries, ...github.entries].sort(oursFirst);
    const failed = {
        ...(npm.failed === undefined ? {} : { npm: npm.failed }),
        ...(github.failed === undefined ? {} : { github: github.failed }),
        ...(github.read.again === undefined ? {} : { githubAgain: github.read.again }),
    };
    return { catalog: { entries, failed }, github: github.read };
}

/** The adventures GitHub offers now, as the catalog gives them, for who has no campaign yet: none is here. `last`, as for the catalog. */
export async function adventureCatalog(context: Context, last: GithubRead = { found: [] }): Promise<{ catalog: Catalog; github: GithubRead; }>
{
    const github = await githubEntries({ adventures: [], themes: [], avatars: [], languages: [] }, context, last, githubTopics.filter((topic) => topic.kind === "adventure"));
    const failed = { ...(github.failed === undefined ? {} : { github: github.failed }), ...(github.read.again === undefined ? {} : { githubAgain: github.read.again }) };
    return { catalog: { entries: github.entries.sort(oursFirst), failed }, github: github.read };
}

/** The extensions npm offers now, for who has no campaign yet. */
export async function extensionCatalog(context: Context): Promise<Catalog>
{
    const npm = await npmEntries(context);
    return { entries: npm.entries.filter((entry) => entry.kind === "extension").sort(oursFirst), failed: npm.failed === undefined ? {} : { npm: npm.failed } };
}

/** The catalog's extensions in a language: those on this computer by their own words, their name and their line (D-502); the others as npm gives them. */
export function extensionsInLanguage(entries: CatalogEntry[], context: Context, language: string): CatalogEntry[]
{
    return entries.map((entry) => {
        try {
            const extension = findExtension(context.extensionFolders ?? [], entry.source.replace(/^npm:/, ""));
            const words = extension === undefined || extension.language.split("-")[0] === language.split("-")[0] ? undefined : extensionWords(extension.folder, language);
            return words === undefined ? entry : { ...entry, title: wordIn(words, entry.title), ...(words.about === undefined ? {} : { description: words.about }) };
        } catch {
            return entry;
        }
    });
}

/** Ours first, then by title. */
function oursFirst(first: CatalogEntry, second: CatalogEntry): number
{
    return Number(second.from === "engine") - Number(first.from === "engine") || first.title.localeCompare(second.title);
}

async function npmEntries(context: Context): Promise<{ entries: CatalogEntry[]; failed?: string; }>
{
    const searched = context.packages === undefined ? { failed: "only the game's server and the command line reach npm" } : await context.packages.search();

    if ("failed" in searched) {
        return { entries: [], failed: searched.failed };
    }

    // A package made for an API this engine does not read is not offered (D-515).
    const listed = searched.filter((one) => kinds.has(one.kind ?? "") && (one.kind === "language" || readsApi(one.api, one.kind === "system" ? "system" : "extension")));
    return { entries: listed.map((one) => npmEntry(one, installedVersion(context, one))) };
}

function npmEntry(found: PackageInfo, installed: string | undefined): CatalogEntry
{
    const origin = packageOrigin({ by: "npm", name: found.name, linked: false, author: found.author });
    return {
        kind: found.kind as CatalogKind,
        title: shortName(found.name).replace(/^system-/, ""),
        ...(found.description === undefined ? {} : { description: found.description }),
        ...origin,
        version: found.version,
        code: found.code === true,
        // Ours by its name alone, as package install reads it; another's by its npm name, never mistaken for one of ours.
        source: origin.from === "engine" ? shortName(found.name) : found.name.startsWith("@") ? found.name : `npm:${found.name}`,
        ...(installed === undefined ? {} : { installed }),
        update: installed !== undefined && isNewerVersion(found.version, installed),
        ...(found.newer === undefined ? {} : { newer: found.newer }),
        ...(found.kind === "extension" && found.system !== undefined ? { system: found.system } : {}),
    };
}

/** The version of this npm package installed here: an extension's, or a game system's. */
function installedVersion(context: Context, found: PackageInfo): string | undefined
{
    if (found.kind === "extension") {
        const here = installedExtensions(context.extensionFolders ?? []).find((one) => one.package === found.name);

        try {
            return here === undefined ? undefined : readExtension(here.folder).version;
        } catch {
            return "broken";
        }
    }

    if (found.kind === "language") {
        return installedLanguages(languageFolders(context)).find((one) => one.package === found.name)?.version;
    }

    // A system npm installed, by its package's own version.
    const folder = systemFolders(context.systemFolders).find((one) => packageIn(one.folder)?.name === found.name)?.folder;
    return folder === undefined ? undefined : packageIn(folder)?.version;
}

function packageIn(folder: string): { name?: string; version?: string; } | undefined
{
    try {
        return JSON.parse(files().text(join(folder, "package.json")) ?? "") as { name?: string; version?: string; };
    } catch {
        return undefined;
    }
}

/** A repository GitHub found by its topic. */
interface Repository
{
    full_name: string;
    default_branch: string;
    description?: string | null;
    stargazers_count?: number;
    html_url: string;
}

/** What this computer has of the packages GitHub may offer, to say which are here and which are newer. */
interface Here
{
    adventures: InstalledAdventure[];
    themes: InstalledTheme[];
    avatars: InstalledAvatar[];
    languages: LanguagePack[];
}

/**
 * The adventures, themes, avatars and languages GitHub has by the topics given, the searches side by side, each repository read from the file at its top; one without
 * one that reads is left out, and a search that fails leaves the others listed.
 */
async function githubEntries(here: Here, context: Context, last: GithubRead, topics: readonly GithubTopic[]): Promise<{ entries: CatalogEntry[]; failed?: string; read: GithubRead; }>
{
    const download = context.download;

    if (download === undefined) {
        return { entries: [], failed: "only the game's server and the command line reach GitHub", read: { found: [] } };
    }

    // GitHub still asks to wait: it is not searched again before then, and what it listed last time stands.
    const waiting = last.again !== undefined && context.now().getTime() < last.again;
    const searched = await Promise.all(topics.map(async (topic): Promise<{ topic: GithubTopic; found: GithubFound[]; failed?: string; again?: number; }> => {
        const lastFound = last.found.filter((one) => one.kind === topic.kind);

        if (waiting) {
            return { topic, found: lastFound, failed: "GitHub asks to wait", again: last.again };
        }

        try {
            const url = `https://api.github.com/search/repositories?q=topic:${topic.topic}&sort=stars&per_page=${mostRepositories}`;
            const repositories = (JSON.parse(new TextDecoder().decode(await download(url, 2 * 1024 * 1024, context.signal))) as { items?: Repository[]; }).items ?? [];
            return { topic, found: await readTops(topic, repositories, download, context.signal) };
        } catch (error) {
            if (error instanceof DownloadRefused && error.again !== undefined) {
                return { topic, found: lastFound, failed: "GitHub asks to wait", again: error.again };
            }

            // The reason without the long address, so that three searches refused alike read as one.
            const why = (error instanceof Error ? error.message : String(error)).replace(/^https:\/\/\S+ /, "").replace(/: check the address.*$/, "");
            return { topic, found: [], failed: why };
        }
    }));
    const found = searched.flatMap((one) => one.found);
    const entries = found.map((one) => {
        try {
            return one.kind === "adventure"
                ? adventureEntry(one.repository, readManifest(one.text, one.repository.full_name), here)
                : one.kind === "theme"
                ? themeEntry(one.repository, one.text, here)
                : one.kind === "avatar"
                ? avatarEntry(one.repository, one.text, here)
                : languageEntry(one.repository, one.text, here);
        } catch {
            return undefined;
        }
    }).filter((one) => one !== undefined);
    const reasons = [...new Set(searched.flatMap((one) => (one.failed === undefined ? [] : [one.failed])))];
    const failed = reasons.map((why) => {
        const kinds = searched.filter((one) => one.failed === why).map((one) => `${one.topic.kind}s`).join(" and ");
        return why === "GitHub asks to wait"
            ? `GitHub asks to wait before it is searched again, as it answers only a few searches a minute without a login: its ${kinds} are those it listed last time, if any`
            : `GitHub could not be asked for its ${kinds}: ${why}`;
    });
    const again = Math.max(0, ...searched.map((one) => one.again ?? 0));
    return { entries, ...(failed.length === 0 ? {} : { failed: failed.join("; ") }), read: { found, ...(again === 0 ? {} : { again }) } };
}

/** Each repository a search found with the file at its top, read side by side; one without it is left out. */
async function readTops(topic: GithubTopic, repositories: Repository[], download: NonNullable<Context["download"]>, signal: AbortSignal | undefined): Promise<GithubFound[]>
{
    const read = await Promise.all(repositories.map(async (repository): Promise<GithubFound | undefined> => {
        try {
            const raw = `https://raw.githubusercontent.com/${repository.full_name}/${repository.default_branch}/${topic.file}`;
            return { kind: topic.kind, repository, text: new TextDecoder().decode(await download(raw, 64 * 1024, signal)) };
        } catch {
            return undefined;
        }
    }));
    return read.filter((one) => one !== undefined);
}

/** An adventure GitHub has, as its adventure.yaml says. */
function adventureEntry(repository: Repository, manifest: AdventureManifest, here: Here): CatalogEntry | undefined
{
    const installed = here.adventures.find((one) => comparableText(one.title) === comparableText(manifest.title))?.version;
    const levels = manifest.levels === undefined ? undefined : manifest.levels.from === manifest.levels.to ? String(manifest.levels.from) : `${manifest.levels.from}-${manifest.levels.to}`;
    return readableEntry({
        ...githubEntry("adventure", repository, manifest.title, manifest.version, installed),
        description: manifest.about,
        ...packageOrigin({ by: "data", source: repository.html_url, author: manifest.author }),
        ...(levels === undefined ? {} : { levels }),
        ...(manifest.length === undefined ? {} : { length: manifest.length }),
        ...(manifest.needs.system === undefined ? {} : { system: manifest.needs.system }),
        language: manifest.language,
    }, manifest.engine);
}

/**
 * A theme GitHub has, by the name, version and engine its theme.yaml gives; here only when it was installed from this repository, never one linked for its
 * author, which nothing updates. Its checks are made as it is installed.
 */
function themeEntry(repository: Repository, text: string, here: Here): CatalogEntry | undefined
{
    const read = parse(text) as { name?: unknown; version?: unknown; engine?: unknown; preview?: unknown; } | null;

    if (typeof read?.name !== "string" || read.name.trim() === "") {
        return undefined;
    }

    const name = read.name;
    const found = here.themes.find((one) => one.linked !== true && isSameSource(unpackedSource(one.entry), repository.html_url));
    const entry = githubEntry("theme", repository, name, versionOf(read.version), found === undefined ? undefined : (found.theme?.version ?? ""));
    const preview = previewWritten(read.preview);
    return readableEntry(preview === undefined ? entry : { ...entry, preview: previewMapped(preview, (file) => previewAddress(repository, file)) }, read.engine);
}

/**
 * An avatar GitHub has, by the name, version and engine its avatar.yaml gives; here only when it was installed from this repository, never one linked for its
 * author. Its checks are made as it is installed.
 */
function avatarEntry(repository: Repository, text: string, here: Here): CatalogEntry | undefined
{
    const read = parse(text) as { name?: unknown; version?: unknown; engine?: unknown; description?: unknown; } | null;

    if (typeof read?.name !== "string" || read.name.trim() === "") {
        return undefined;
    }

    const found = here.avatars.find((one) => one.linked !== true && isSameSource(unpackedSource(one.entry), repository.html_url));
    const entry = githubEntry("avatar", repository, read.name, versionOf(read.version), found === undefined ? undefined : (found.avatar?.version ?? ""));
    return readableEntry(typeof read.description === "string" && read.description.trim() !== "" ? { ...entry, description: read.description } : entry, read.engine);
}

/** A theme's preview as its theme.yaml writes it, one file for both modes or one for each; its checks are made as it is installed. */
function previewWritten(given: unknown): ThemePreview | undefined
{
    const file = (value: unknown): string | undefined => (typeof value === "string" && value.trim() !== "" ? value.trim() : undefined);

    if (typeof given !== "object" || given === null) {
        const both = file(given);
        return both === undefined ? undefined : { light: both, dark: both };
    }

    const byMode = given as Record<string, unknown>;
    const [light, dark] = [file(byMode.light), file(byMode.dark)];
    return light === undefined && dark === undefined ? undefined : { ...(light === undefined ? {} : { light }), ...(dark === undefined ? {} : { dark }) };
}

/**
 * The address the dashboard serves a theme's preview at, read from its repository's branch (D-640): the server checks each part, and that it is a picture.
 * The same as the route of src/server/dashboard/files.ts, catalogPreviewAddress.
 */
function previewAddress(repository: Repository, file: string): string
{
    const query = new URLSearchParams({ repo: repository.full_name, branch: repository.default_branch, file: file.replaceAll("\\", "/").replace(/^(\.\/)+/, "") });
    return `/api/catalog/preview?${query.toString()}`;
}

/** A language GitHub has, by the code, name, version and engine its language.yaml gives: here only when it was installed from this repository, never npm's. */
function languageEntry(repository: Repository, text: string, here: Here): CatalogEntry | undefined
{
    const read = parse(text) as { code?: unknown; name?: unknown; version?: unknown; engine?: unknown; } | null;

    if (typeof read?.code !== "string" || typeof read.name !== "string") {
        return undefined;
    }

    const code = read.code;
    const installed = here.languages.find((one) => isSameSource(unpackedSource(one.folder), repository.html_url))?.version;
    return readableEntry({ ...githubEntry("language", repository, read.name, versionOf(read.version), installed), language: code }, read.engine);
}

/**
 * An adventure, a theme, an avatar or a language as this engine reads it, by the lowest rpg-engine its file asks (D-515 (2)): one that asks a newer engine is no update, and says the
 * engine its version needs; not offered when it is not here, as npm's that no version of reads, since adding it would be refused.
 */
function readableEntry(entry: CatalogEntry, asked: unknown): CatalogEntry | undefined
{
    const engine = newerEngineAsked(asked);

    if (engine === undefined) {
        return entry;
    }

    if (entry.installed === undefined) {
        return undefined;
    }

    const { version, ...rest } = entry;
    const newer = version !== undefined && (entry.installed === "" || isNewerVersion(version, entry.installed));
    return { ...rest, ...(entry.installed === "" ? {} : { version: entry.installed }), update: false, ...(newer ? { newer: { version, engine } } : {}) };
}

/** What every package GitHub has gives: whose it is by its repository, never code, added by its link; its version here, and whether GitHub's is newer: only when both are known. */
function githubEntry(kind: CatalogKind, repository: Repository, title: string, version: string | undefined, installed: string | undefined): CatalogEntry
{
    return {
        kind,
        title,
        ...(typeof repository.description === "string" ? { description: repository.description } : {}),
        ...packageOrigin({ by: "data", source: repository.html_url }),
        ...(version === undefined ? {} : { version }),
        code: false,
        source: repository.html_url,
        ...(installed === undefined ? {} : { installed }),
        update: installed !== undefined && installed !== "" && version !== undefined && isNewerVersion(version, installed),
        ...(repository.stargazers_count === undefined ? {} : { stars: repository.stargazers_count }),
    };
}

/** A version as a YAML file may write it, 1.0 a number; undefined when it gives none. */
function versionOf(value: unknown): string | undefined
{
    return typeof value === "string" || typeof value === "number" ? String(value) : undefined;
}
