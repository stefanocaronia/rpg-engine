// What the launcher's page asks the launcher: the campaigns of this computer, and one opened, made, added or taken off the list.
import type { HostWish } from "../api.ts";
import type { ChatHost } from "../data.ts";
import type { Catalog, CatalogEntry } from "../packages/api.ts";
import type { Suggested } from "../packages/suggested.tsx";
import { refusalText } from "../parts/refusals.ts";
import { pageLocale, t } from "../text.ts";

/** A campaign as the launcher lists it. */
export interface ListedCampaign
{
    /** Its folder, by its whole path. */
    root: string;
    name: string;
    system?: string;
    language?: string;
    /** What it is for, where it is for writing an adventure (D-627); a game where left out. */
    kind?: "writing";
    /** When it was last opened from the launcher, as an ISO date. */
    opened?: string;
    /** Its table answers now. */
    open: boolean;
    /** Its folder, or its file, is gone. */
    missing: boolean;
    /** Why its file does not read, where it does not: the launcher's words, and their code with its values, which the page says in its own. */
    problem?: string;
    problemCode?: string;
    problemValues?: Record<string, string>;
    /** The colours of its theme's dice, the body and the ink of the numbers, in each look of the page, where its game system has a theme. */
    colours?: { light: { body: string; ink: string; }; dark: { body: string; ink: string; }; };
    /** Its player character, and the address of their portrait where they have one. */
    character?: { name: string; portrait?: string; };
}

/** What the launcher's page shows: the engine, the folder new campaigns go in, the campaigns in their order, and what a new one may be made with. */
export interface LauncherNow
{
    version: string;
    folder: string;
    /** The folder new adventures to write go in. */
    adventures: string;
    campaigns: ListedCampaign[];
    hosts: ChatHost[];
    /** Whether VS Code is on this computer: a campaign's folder opens in it too. */
    vsCode: boolean;
    /** The game systems a new campaign may play: `install` for one of ours this computer lacks, which making the campaign downloads; `levelless` for one without levels. */
    systems: { name: string; title: string; install?: true; levelless?: true; }[];
    languages: string[];
    /** A window of the computer asks the player's yes to an extension of the adventure being played. */
    asking?: true;
    /** The campaign being made is whole, and its page opens: it can no longer be stopped. */
    opening?: true;
}

/** An adventure the launcher read, before it is played: what its author says of it, and what playing it installs. */
export interface AdventureShown
{
    /** What it is played by. */
    id: string;
    title: string;
    about: string;
    language: string;
    version: string;
    author?: string;
    levels?: string;
    length?: string;
    party?: string;
    /** Its strong themes, in its author's words. */
    content: string[];
    /** The game system it is played with, `install` where playing it downloads it; none where the player chooses one. */
    system?: { name: string; title: string; install?: true; };
    /** The extensions it needs; `asks` for one not ours, which a window of the computer asks the player's yes for. */
    extensions: { name: string; asks: boolean; }[];
    /** The extensions its author suggests, each with why; what they do comes apart, by readSuggested. */
    suggests: { name: string; why: string; note?: string; }[];
}

/** The extensions npm offers a new campaign, and whether it did not answer. */
export interface ExtensionsOffered
{
    entries: CatalogEntry[];
    away?: true;
}

/** What the catalog offers, and whether it did not answer or asks to wait: what it listed last time stays then. */
export interface AdventuresOffered
{
    entries: CatalogEntry[];
    away?: "away" | "wait";
}

/** A new campaign as the page asks for it; without a folder it goes in one named after it, in the folder of new campaigns. */
export interface CampaignWish
{
    name: string;
    folder?: string;
    language: string;
    system: string;
    /** What the campaign is for: writing an adventure; a game where left out. */
    kind?: "writing";
    /** The adventure it is made for, by the id the launcher read it with: made whole with it, or not at all. */
    adventure?: string;
    /** The extensions it starts with, by what the catalog adds them by. */
    extensions?: string[];
    host?: string;
    model?: string;
    effort?: string;
}

/**
 * A refusal: in the page's words where the launcher gave its code, else in the launcher's; with the file of the table's log on this computer, where a table
 * did not start or does not answer.
 */
export interface Refused
{
    error: string;
    log?: string;
}

/** The launcher as it is now; it throws, in the page's words, when it does not answer. */
export async function readLauncher(): Promise<LauncherNow>
{
    try {
        const response = await fetch(inLanguage("/api/launcher"));

        if (response.ok) {
            return await response.json() as LauncherNow;
        }
    } catch {
        // Said below, in the page's words.
    }

    throw new Error(away());
}

/** Opens a campaign, its table started where none answers, which may take some seconds: its page's link, and whether the launcher opened it in a window. */
export function openCampaign(root: string): Promise<{ url: string; window?: boolean; } | Refused>
{
    return ask({ open: { root } });
}

/** Makes a campaign and opens it: its page's link, its folder and whether it opened in a window; a refusal names its folder once it was made. */
export function createCampaign(wish: CampaignWish): Promise<{ url: string; root: string; window?: boolean; } | (Refused & { root?: string; })>
{
    return ask({ create: wish });
}

/** The adventures of the catalog; `fresh` asks for them again. */
export async function readOffered(fresh: boolean): Promise<AdventuresOffered>
{
    const read = await sent<Catalog>(() => fetch(fresh ? "/api/adventures?fresh=true" : "/api/adventures"));

    if ("error" in read) {
        return { entries: [], away: "away" };
    }

    return { entries: read.entries, ...(read.failed.githubAgain !== undefined ? { away: "wait" } : read.failed.github !== undefined ? { away: "away" } : {}) };
}

/** The extensions npm offers, in the page's language where this computer has their words. */
export async function readExtensions(): Promise<ExtensionsOffered>
{
    const read = await sent<Catalog>(() => fetch(inLanguage("/api/extensions")));
    return "error" in read || read.failed.npm !== undefined ? { entries: [], away: true } : { entries: read.entries };
}

/** What the adventure read last suggests, each told before it is taken; those it names said as out of reach where the launcher does not answer. */
export async function readSuggested(adventure: AdventureShown): Promise<Suggested[]>
{
    const read = await sent<{ suggested: Suggested[]; }>(() => fetch(inLanguage("/api/suggested", { adventure: adventure.id })));
    return "error" in read ? adventure.suggests.map((one) => ({ ...one, title: one.name, sets: [], says: [], problem: { code: "away" } })) : read.suggested;
}

/** Stops the campaign being made: what asked for it hears that nothing of it is left. */
export function stopMaking(): Promise<object | Refused>
{
    return ask({ stop: true });
}

/** An address whose answer holds words of packages, asked in the page's language. */
function inLanguage(address: string, asks: Record<string, string> = {}): string
{
    const query = new URLSearchParams({ ...asks, ...(pageLocale() === "en" ? {} : { language: pageLocale() }) });
    return query.size === 0 ? address : `${address}?${query}`;
}

/** Reads an adventure, by its link or from a .zip the player picked: what it is, or why it cannot be played. */
export function readAdventure(given: string | File): Promise<AdventureShown | Refused>
{
    return sent(() =>
        typeof given === "string"
            ? fetch("/api/adventures", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ link: given }) })
            : fetch("/api/adventures", { method: "POST", headers: { "Content-Type": "application/zip", "X-File-Name": encodeURIComponent(given.name) }, body: given })
    );
}

/** Lists a folder that holds a campaign: the campaigns after it. */
export function addCampaign(root: string): Promise<{ campaigns: ListedCampaign[]; } | Refused>
{
    return ask({ add: { root } });
}

/**
 * Has the player choose a folder in the system's own window, titled with the words of the control they clicked and open in `start`: the folder, or that
 * they chose none.
 */
export function pickFolder(words: string, start?: string): Promise<{ folder: string; } | { cancelled: true; } | Refused>
{
    return ask({ pick: { title: windowTitle(words), ...(start === undefined ? {} : { start }) } });
}

/** The words of a control as the title of the window it opens: without the ellipsis that says it opens one, and as long as the launcher takes. */
export function windowTitle(words: string): string
{
    const title = words.replace(/\s*(?:…|\.\.\.)\s*$/u, "").trim();
    return (title === "" ? words.trim() : title).slice(0, 120);
}

/** Takes a campaign off the list, never a file of it: the campaigns after it. */
export function forgetCampaign(root: string): Promise<{ campaigns: ListedCampaign[]; } | Refused>
{
    return ask({ forget: { root } });
}

/** Opens a listed campaign's folder in the system's file manager, or in VS Code. */
export function showFolder(root: string, app: "files" | "code"): Promise<object | Refused>
{
    return ask({ show: { root, app } });
}

/** Asks the launcher something of an AI app (T-290): to install it, to sign in to it, to look at the apps again; the apps after it, where it says them. */
export function changeHost(wish: HostWish): Promise<{ hosts?: ChatHost[]; } | Refused>
{
    return ask(wish);
}

/** Asks one thing of the launcher: what it answers, a refusal in the page's words by its code, else in the launcher's own, or that it does not answer. */
function ask<Answer extends object>(wish: object): Promise<Answer | Refused>
{
    return sent(() => fetch("/api/launcher", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(wish) }));
}

/** What the launcher answers to a request, as ask says it. */
async function sent<Answer extends object>(send: () => Promise<Response>): Promise<Answer | Refused>
{
    try {
        const response = await send();
        const body = await response.json().catch(() => ({})) as Answer & { error?: string; code?: string; values?: Record<string, string>; };
        return response.ok && body.error === undefined ? body : { ...body, error: refusalText(body, away()) };
    } catch {
        return { error: away() };
    }
}

function away(): string
{
    return t("It did not reach the game: try again.");
}
