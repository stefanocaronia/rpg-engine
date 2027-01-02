// The launcher's campaigns as its page reads them: how each stands, when it was last opened in the reader's words, and the new campaign as its form holds it.
// No drawing here: the page's parts draw what these say.
import type { CatalogEntry } from "../packages/api.ts";
import { foldedText } from "../text.ts";
import type { AdventureShown, CampaignWish, LauncherNow, ListedCampaign } from "./api.ts";

/** How a listed campaign stands: its folder gone, its file unreadable, its table answering, or ready to open. */
export type CampaignState = "missing" | "unreadable" | "open" | "ready";

/** How a campaign stands; a folder that is gone says so before a file that does not read. */
export function campaignState(campaign: ListedCampaign): CampaignState
{
    return campaign.missing ? "missing" : campaign.problem !== undefined ? "unreadable" : campaign.open ? "open" : "ready";
}

/** Whether a campaign can be opened: one whose folder is gone, or that does not read, can only be taken off the list. */
export function opens(campaign: ListedCampaign): boolean
{
    const state = campaignState(campaign);
    return state === "open" || state === "ready";
}

/**
 * When a campaign was last opened, as a game says it, in a language: today, yesterday, some days or weeks ago, then its day, with the year when it is not
 * this one; nothing for one never opened, or a date that does not read. A moment ahead of the clock is today.
 */
export function openedLabel(opened: string | undefined, now: Date, locale: string): string | undefined
{
    const date = opened === undefined ? undefined : new Date(opened);

    if (date === undefined || Number.isNaN(date.getTime())) {
        return undefined;
    }

    const midnight = (day: Date): number => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
    const days = Math.max(0, Math.round((midnight(now) - midnight(date)) / 86_400_000));
    const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

    if (days < 7) {
        return relative.format(-days, "day");
    }

    if (days < 30) {
        return relative.format(-Math.floor(days / 7), "week");
    }

    return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) }).format(date);
}

/** The list in its two groups, each in the launcher's order: the campaigns to play, and the adventures being written, which are no game (D-632). */
export function campaignGroups(campaigns: ListedCampaign[]): { games: ListedCampaign[]; adventures: ListedCampaign[]; }
{
    return { games: campaigns.filter((campaign) => campaign.kind !== "writing"), adventures: campaigns.filter((campaign) => campaign.kind === "writing") };
}

/** A folder's own name, the last part of its path, as either system writes it. */
export function folderName(path: string): string
{
    return path.split(/[\\/]/).filter((part) => part !== "").at(-1) ?? path;
}

/**
 * The campaign of the list at the folder an address asks for, compared as the launcher compares its folders, which it gives whole: in any case where the
 * path is one of Windows, with a separator at its end or not; none where it is no campaign of the list.
 */
export function listedAt(campaigns: ListedCampaign[], root: string): ListedCampaign | undefined
{
    const key = (path: string): string => {
        const plain = path.length > 1 ? path.replace(/[\\/]+$/, "") : path;
        return /^([a-z]:|\\\\)/i.test(path) ? plain.toLowerCase() : plain;
    };

    return campaigns.find((campaign) => key(campaign.root) === key(root));
}

/** What a new campaign is for: a game to play, or an adventure to write with an AI, for others to play. Chosen by its button, never changed. */
export type CampaignKind = "game" | "writing";

/** A new campaign as its form holds it: the folder only when the player chose one. The AI app is chosen in the campaign's chat, never here. */
export interface NewCampaign
{
    name: string;
    kind: CampaignKind;
    language: string;
    system: string;
    folder?: string;
    /** The adventure it is made for, by what the launcher read it as. */
    adventure?: string;
    /** The extensions it starts with, by what the catalog adds them by; none at first. */
    extensions: string[];
}

/** How long a campaign's name may be, as the launcher takes it. */
export const mostName = 80;

/**
 * The form as it opens, as its button asked: the page's own language where the launcher offers it, else English; the first game system. Made for an adventure, its
 * title as the name, its language and the system it is played with, each the player's to change but a system the adventure fixes.
 */
export function firstForm(launcher: Pick<LauncherNow, "languages" | "systems" | "campaigns">, pageLanguage: string, kind: CampaignKind = "game", adventure?: AdventureShown): NewCampaign
{
    return {
        name: adventure === undefined ? "" : freeName(adventure.title, launcher.campaigns, mostName),
        kind,
        language: adventure?.language ?? (launcher.languages.includes(pageLanguage) ? pageLanguage : launcher.languages.includes("en") ? "en" : launcher.languages[0] ?? "en"),
        system: adventure?.system?.name ?? playableSystems(launcher.systems, adventure)[0]?.name ?? "",
        ...(adventure === undefined ? {} : { adventure: adventure.id }),
        extensions: [],
    };
}

/** The game systems the form offers: with an adventure written for some levels, those that have levels. */
export function playableSystems(systems: LauncherNow["systems"], adventure: Pick<AdventureShown, "levels"> | undefined): LauncherNow["systems"]
{
    return adventure?.levels === undefined ? systems : systems.filter((system) => system.levelless !== true);
}

/** The extensions of the catalog a campaign of this game system may use: those for any, and those made for it (D-548). */
export function fittingExtensions<Entry extends { system?: string; }>(entries: Entry[], system: string): Entry[]
{
    return entries.filter((entry) => entry.system === undefined || foldedText(entry.system) === foldedText(system));
}

/** The form with another game system, without the extensions made for the one before, and the names of those taken off. */
export function withSystem(form: NewCampaign, system: string, entries: { source?: string; title: string; system?: string; }[]): { form: NewCampaign; dropped: string[]; }
{
    const fitting = fittingExtensions(entries, system).map((entry) => entry.source);
    const gone = form.extensions.filter((source) => !fitting.includes(source));
    return { form: { ...form, system, extensions: form.extensions.filter((source) => fitting.includes(source)) }, dropped: entries.filter((entry) => entry.source !== undefined && gone.includes(entry.source)).map((entry) => entry.title) };
}

/** The languages the form offers: those of the page, and the adventure's own where it is another. */
export function playableLanguages(languages: string[], adventure: Pick<AdventureShown, "language"> | undefined): string[]
{
    return adventure === undefined || languages.includes(adventure.language) ? languages : [adventure.language, ...languages];
}

/** The form without the folder the player chose: the campaign goes where new ones do. */
export function inUsualFolder(form: NewCampaign): NewCampaign
{
    const { folder: _, ...usual } = form;
    return usual;
}

/** What the form asks of the launcher: nothing while it has no name or no game system. Its kind only for writing, as a game is the kind left out. */
export function wishOf(form: NewCampaign): CampaignWish | undefined
{
    const name = form.name.trim();

    if (name === "" || form.system === "" || form.language === "") {
        return undefined;
    }

    return {
        name,
        ...(form.folder === undefined ? {} : { folder: form.folder }),
        language: form.language,
        system: form.system,
        ...(form.kind === "writing" ? { kind: form.kind } : {}),
        ...(form.adventure === undefined ? {} : { adventure: form.adventure }),
        ...(form.extensions.length === 0 ? {} : { extensions: form.extensions }),
    };
}

/** A name for a campaign that no other of the list has: the one given, else with 2, 3… after it, at most `most` characters long. */
export function freeName(name: string, campaigns: Pick<ListedCampaign, "name">[], most: number): string
{
    const taken = (candidate: string): boolean => campaigns.some((campaign) => foldedText(campaign.name.trim()) === foldedText(candidate));
    const first = name.slice(0, most).trim();
    let free = first;

    for (let count = 2; taken(free); count++) {
        free = `${first.slice(0, most - String(count).length - 1).trim()} ${count}`;
    }

    return free;
}

/** The catalog's adventures with those in the reader's language first, each group in the order it came. */
export function offeredFirst(entries: CatalogEntry[], locale: string): CatalogEntry[]
{
    const own = (entry: CatalogEntry): boolean => entry.language?.split("-")[0].toLowerCase() === locale.split("-")[0].toLowerCase();
    return [...entries.filter(own), ...entries.filter((entry) => !own(entry))];
}
