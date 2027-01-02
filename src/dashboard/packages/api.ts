// What the page asks the server of the packages: those installed and what they add to the page, the engine's own version, the catalog, the library of adventures, and
// the installs, updates and removals, each of which waits for a yes on the computer.
import { readJson, turnQuery } from "../api.ts";
import type { PreviewByMode, ShownModule, ShownWidget } from "../data.ts";
import { refusalText, type Refused } from "../parts/refusals.ts";
import { t } from "../text.ts";
import type { Suggested } from "./suggested.tsx";

/** Whose a package is, as the server says it: RPG Engine's, the community's from npm or a link, or local, from a folder or a file of this computer; who made it, when known. */
export interface ShownOrigin
{
    from: "engine" | "community" | "local";
    author?: string;
}

/** An extension on this computer (D-475): with whether the campaign uses it, or broken when it does not read; with where its problems are reported. */
export type ShownExtension =
    | ({ name: string; package: string; version: string; title: string; about: string; code: boolean; used: boolean; issues?: string; } & ShownOrigin)
    | { name: string; package: string; broken: string; issues?: string; };

/** A game system on this computer (D-485): the campaign plays one, chosen in its setup; one npm installed has its package. */
export interface ShownSystem extends ShownOrigin
{
    name: string;
    title: string;
    version?: string;
    package?: string;
    used: boolean;
    code: boolean;
    /** Where its problems are reported, as its package says. */
    issues?: string;
}

/** A language package on this computer (D-485 (3)): the dashboard's words made by hand, for every campaign. */
export interface ShownLanguage extends ShownOrigin
{
    code: string;
    name: string;
    package: string;
    version: string;
    /** A package of data alone, from a link, a .zip or a folder, never npm (D-574). */
    unpacked?: true;
    /** Where its problems are reported, as its package says. */
    issues?: string;
}

/** A theme installed on this computer for every campaign (D-574): its id and name, its version if it gives one; why it is not offered, when it fails a check. */
export interface ShownInstalledTheme extends ShownOrigin
{
    id: string;
    name: string;
    version?: string;
    /** The addresses of its preview by mode, when it gives one (D-640). */
    preview?: PreviewByMode;
    problems?: string[];
}

/** An avatar of the game master installed on this computer (D-662): its id, name, version and line, the folder a linked one is read from, why one fails its checks. */
export interface ShownInstalledAvatar extends ShownOrigin
{
    id: string;
    name: string;
    version?: string;
    description?: string;
    linked?: string;
    problems?: string[];
}

/** An adventure of the campaign, with the game date it came in on, and whether it can still go: not once the story touched it (D-476). */
export interface ShownAdventure extends ShownOrigin
{
    title: string;
    version: string;
    since?: string;
    removable: boolean;
}

/** What the player does with a package already here: update it, take it out of the campaign, or off this computer. */
export type PackageAction = "update" | "remove" | "uninstall";

/** The package the server works on, one at a time: what it does, and whether it waits for the player's yes in a window of their computer (D-478). */
export interface PackageWork
{
    name: string;
    action: "add" | PackageAction | "library" | "engine";
    phase: "working" | "yes";
}

/**
 * RPG Engine itself (D-515 (3)): its version, npm's latest and whether it is newer, or why npm was not asked; how it is installed: by npm globally, which the
 * page updates, by npm link of a folder, or any other way, from a folder.
 */
export interface EngineView
{
    version: string;
    latest?: string;
    update?: boolean;
    failed?: string;
    install: "global" | "link" | "other";
    folder?: string;
    working?: PackageWork;
}

/** RPG Engine and what npm has of it; undefined where the page is not served by the game's own server, which alone updates it. */
export async function readEngine(): Promise<EngineView | undefined>
{
    const response = await fetch("/api/engine");

    if (response.status === 400) {
        return undefined;
    }

    const body = await response.json() as EngineView | { error: string; };

    if ("error" in body) {
        throw new Error(body.error);
    }

    return body;
}

/**
 * What updating RPG Engine came to: the version installed, and whether a new chat or the app opened again brings it; or the engine's words, and why: another
 * package at work, the player's no, no window for their yes, or npm's failure.
 */
export type EngineOutcome = { done: true; version: string; restart: "chat" | "app"; } | { done: false; error: string; code?: "busy" | "declined" | "no-window" | "engine-failed"; };

/** Installs npm's latest RPG Engine as it was installed: the chat and this page go on with the one they started with. */
export async function updateEngine(): Promise<EngineOutcome>
{
    try {
        const response = await fetch("/api/engine", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update" }) });
        const body = await response.json().catch(() => ({})) as Refused & { version?: string; restart?: "chat" | "app"; };

        if (response.status === 202 && body.version !== undefined) {
            return { done: true, version: body.version, restart: body.restart === "app" ? "app" : "chat" };
        }

        const code = body.code === "busy" || body.code === "declined" || body.code === "no-window" || body.code === "engine-failed" ? body.code : undefined;
        return { done: false, error: refusalText(body, t("It did not reach the game: try again.")), ...(code === undefined ? {} : { code }) };
    } catch {
        return { done: false, error: t("It did not reach the game: try again.") };
    }
}

/** The packages as the page shows them (D-485): by kind, with the one being worked on. */
export interface PackagesView
{
    system: { name: string; title: string; } | null;
    systems?: ShownSystem[];
    adventures?: ShownAdventure[];
    installed: ShownExtension[];
    missing: string[];
    languages?: ShownLanguage[];
    themes?: ShownInstalledTheme[];
    avatars?: ShownInstalledAvatar[];
    working?: PackageWork;
}

/** The packages here, at once: without npm. */
export async function readPackages(): Promise<PackagesView>
{
    return await readJson<PackagesView>("/api/packages");
}

/** The campaign's game system and extensions npm has a newer version of, by their npm names: npm asked at most once a day. */
export async function readPackageUpdates(): Promise<string[]>
{
    return (await readJson<{ newer: string[]; }>("/api/package-updates")).newer;
}

/** The widgets of the campaign's extensions (D-502), each where it stands and with what it shows now. */
export async function readWidgets(): Promise<ShownWidget[]>
{
    const query = new URLSearchParams(turnQuery());
    return (await readJson<{ widgets: ShownWidget[]; }>(query.size === 0 ? "/api/widgets" : `/api/widgets?${query}`)).widgets;
}

/** What a package's widget shows for a card or a page of its page code, for who (D-514): nothing when the package or the widget is not the campaign's. */
export async function readWidgetData(owner: string, widget: string, who: string | undefined): Promise<{ data?: unknown; } | undefined>
{
    const query = new URLSearchParams({ package: owner, widget, ...(who === undefined ? {} : { who }), ...turnQuery() });
    const response = await fetch(`/api/widget?${query.toString()}`);
    const body = await response.json() as { shows?: { data?: unknown; }; error?: string; };

    if (body.error !== undefined) {
        throw new Error(body.error);
    }

    return body.shows;
}

/** The page modules of the campaign's system and extensions whose code runs (D-510, D-511), the system's first. */
export async function readModules(): Promise<ShownModule[]>
{
    return (await readJson<{ modules: ShownModule[]; }>("/api/modules")).modules;
}

/** The kinds of packages. */
export type PackageKind = "system" | "adventure" | "extension" | "language" | "theme" | "avatar";

/** A package one may add (D-486): what the player needs to trust it, whether it brings code, what to add it by, and whether it is here already. */
export interface CatalogEntry extends ShownOrigin
{
    kind: PackageKind;
    title: string;
    description?: string;
    version?: string;
    code: boolean;
    source: string;
    /** Its version here; empty for a theme installed without one. */
    installed?: string;
    update: boolean;
    levels?: string;
    length?: string;
    /** An adventure's language; a language's own code, from GitHub. */
    language?: string;
    stars?: number;
    /** The game system an extension is made for (D-548). */
    system?: string;
    /** Its latest version, when that one needs a newer RPG Engine: `version` is then the newest this one reads (D-515 (2)). */
    newer?: { version: string; engine?: string; };
    /** A theme's preview by mode, when it names one: addresses of the dashboard's (D-640). */
    preview?: PreviewByMode;
}

/** What npm and GitHub offer, and the one that did not answer, in its own words. */
export interface Catalog
{
    entries: CatalogEntry[];
    /** `githubAgain`: GitHub asked to wait until then, in ms since 1970, and its packages are those it listed last time. */
    failed: { npm?: string; github?: string; githubAgain?: number; };
}

/** The catalog (D-486), as the server keeps it for ten minutes; `fresh` asks npm and GitHub again. */
export async function readCatalog(fresh: boolean): Promise<Catalog>
{
    return await readJson<Catalog>(fresh ? "/api/catalog?fresh=true" : "/api/catalog");
}

/** The extensions the campaign's adventures suggest and it has not, each told, with who suggests it (ADV-11). */
export async function readSuggested(): Promise<(Suggested & { by: string; })[]>
{
    return (await readJson<{ suggested: (Suggested & { by: string; })[]; }>("/api/suggested")).suggested;
}

/** What a package's work came to: done, with the kind the engine recognized in what was added; or the engine's words, and why the yes was not given. */
export type PackageOutcome = { done: true; kind?: PackageKind; suggested?: { by: string; set: string[]; }; } | { done: false; error: string; code?: "declined" | "no-window" | "busy"; };

/** Adds what the player wrote (D-485 (1)): a link, a GitHub repository's too, an npm name or a folder of this computer; the engine tells its kind. */
export async function addSource(source: string): Promise<PackageOutcome>
{
    return await packageWork(() => fetch("/api/add", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source }) }));
}

/** Adds a .zip or a .tgz the player picked, sent as it is with its name. */
export async function addFile(file: File): Promise<PackageOutcome>
{
    return await packageWork(() => fetch("/api/add", { method: "POST", headers: { "Content-Type": file.type || "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) }, body: file }));
}

/** Updates a package, takes it out of the campaign or off this computer: an adventure by its title, the others by their name or package. */
export async function changePackage(action: PackageAction, name: string): Promise<PackageOutcome>
{
    return await packageWork(() => fetch("/api/package", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, name }) }));
}

async function packageWork(send: () => Promise<Response>): Promise<PackageOutcome>
{
    try {
        const response = await send();
        const body = await response.json().catch(() => ({})) as Refused & { kind?: PackageKind; suggested?: { by: string; set: string[]; }; };

        if (response.status === 202) {
            return { done: true, ...(body.kind === undefined ? {} : { kind: body.kind }), ...(body.suggested === undefined ? {} : { suggested: body.suggested }) };
        }

        const code = body.code === "declined" || body.code === "no-window" || body.code === "busy" ? body.code : undefined;
        return { done: false, error: refusalText(body, t("It did not reach the game: try again.")), ...(code === undefined ? {} : { code }) };
    } catch {
        return { done: false, error: t("It did not reach the game: try again.") };
    }
}

/**
 * A folder or a book of this computer's library (D-491 (13)): its books read and being read, those skipped and why, whether it is there, whether it holds too
 * many; whether this campaign uses it, and whether it is on this computer, as one the campaign lists may not be.
 */
export interface LibraryEntry
{
    path: string;
    books: number;
    reading: number;
    /** Each with the engine's words, and their kind, which the page says in the player's. */
    skipped: { name: string; why: string; kind: "password" | "drm" | "stuck" | "denied" | "broken"; }[];
    missing: boolean;
    crowded: boolean;
    used: boolean;
    onComputer: boolean;
}

/** This computer's library as the page shows it, with the work under way. */
export interface LibraryView
{
    entries: LibraryEntry[];
    working?: PackageWork;
}

/** This computer's library, with what this campaign uses, at once. */
export async function readLibrary(): Promise<LibraryView>
{
    return await readJson<LibraryView>("/api/library");
}

/**
 * Turns a folder or a book of this computer on in the campaign's library, adding it to the computer first with the player's yes in a window; off; or takes it
 * off this computer.
 */
export async function changeLibrary(action: "add" | "remove" | "forget", path: string): Promise<PackageOutcome>
{
    return await packageWork(() => fetch("/api/library", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, path }) }));
}
