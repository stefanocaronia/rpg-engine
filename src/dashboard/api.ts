// What the page asks the dashboard's server: view, how the numbers of a group are made (FOR-8), and what the master asks, which a click answers (D-279).
import type {
    ActsShown,
    AdventureDocument,
    AdventurePrint,
    AskedNow,
    ChatChoice,
    ChatMessage,
    ChoicesNow,
    MasterNow,
    PlayerSetting,
    RealStreets,
    ResetPoint,
    SharedPrefs,
    ShownAvatars,
    ShownDeck,
    ShownPlace,
    ShownTheme,
    View,
    WorldMap,
} from "./data.ts";
import { refusalText, type Refused } from "./parts/refusals.ts";
import { t } from "./text.ts";

/** The saves as the Saves section shows them, with what the mode lets the player do (D-359). */
export type SavesView = Extract<View, { kind: "saves"; }>;

/** A picture's address, with when its file last changed, so that it comes again only when it changes. */
export function pictureAddress(picture: { file: string; version: number; }): string
{
    return `/images/${encodeURIComponent(picture.file)}?v=${picture.version}`;
}

// The turn of a fight the chat shows while it holds the ones after it (T-644).
let turnShown: number | undefined;

/**
 * From now on the game's own view but for its rolls, the sheets, the journal, the world, the decks and the packages' widgets are read as that turn of the fight left them, while the chat holds the
 * turns after it; as they are now with none.
 */
export function readAsOfTurn(turn: number | undefined): void
{
    turnShown = turn;
}

/** What a reading that follows the turn the chat shows adds to its address: nothing out of one. */
export function turnQuery(): { turn?: string; }
{
    return turnShown === undefined ? {} : { turn: String(turnShown) };
}

/** One of the campaign's own views, as the journal or the map, as the turn the chat shows left it. */
async function readPart(part: Record<string, string>): Promise<View>
{
    return await readJson<View>(`/api/view?${new URLSearchParams({ ...part, ...turnQuery() })}`);
}

/** What of the game's view is no part of the fight's story, read as it is now whatever turn the chat shows: the rolls, which fly as the chat tells each, and what the page says of the campaign itself. */
const presentParts: readonly string[] = ["rolls", "rollsTotal", "campaign", "language", "words", "problems", "importing", "textsTranslating"];

/** The game's view as a turn `left` it, with the present parts of it as they are `now`; one that is there no more, as an import that ended, goes. */
function presentWith<Overview extends object>(left: Overview, now: Overview): Overview
{
    const parts = (view: Overview, present: boolean): [string, unknown][] => Object.entries(view).filter(([name]) => presentParts.includes(name) === present);
    return Object.fromEntries([...parts(left, false), ...parts(now, true)]) as Overview;
}

/**
 * What view gives: the party, with the last rolls, as many as asked, and the place of the player character `focus` names (VIEW-12); or a page. As the turn the
 * chat shows left it, where the party stood then too, but for its present parts.
 */
export async function readView(page?: string, rolls?: number, focus?: string): Promise<View>
{
    if (page !== undefined) {
        return await readPart({ page });
    }

    const query = new URLSearchParams({ ...(rolls === undefined ? {} : { rolls: String(rolls) }), ...(focus === undefined ? {} : { focus }) });
    const now = readJson<View>(query.size === 0 ? "/api/view" : `/api/view?${query}`);
    const then = turnShown === undefined ? undefined : readPart(focus === undefined ? {} : { focus });
    const [game, left] = await Promise.all([now, then]);
    return game.kind === "overview" && left?.kind === "overview" ? presentWith(left, game) : game;
}

/** The world map as the player character knows it (VIEW-7). */
export async function readMap(): Promise<WorldMap>
{
    const body = await readPart({ map: "true" });

    if (body.kind !== "map") {
        throw new Error(t("There is no player character yet: the map starts with one."));
    }

    return body;
}

/** A real city's streets the player character sees (CIT-12), asked once for each version the map gives; none from a server that gives none. */
export async function readStreets(town: string): Promise<RealStreets | undefined>
{
    const body = await readPart({ streets: town });
    return body.kind === "streets" ? body : undefined;
}

/** A level the character knows of the structure it stands in, as the strip of the levels looks at it (LVL-4): its place with the party alone on its map. */
export async function readLook(level: string): Promise<ShownPlace | undefined>
{
    const body = await readPart({ look: level });
    return body.kind === "look" ? body.place : undefined;
}

/** The decks of cards as the player sees them (VIEW-16); none before there is a player character, or from a server older than the page. */
export async function readDecks(): Promise<ShownDeck[]>
{
    const body = await readPart({ decks: "true" });
    return body.kind === "decks" ? body.decks : [];
}

/** The adventure's document of a campaign for writing (D-630), by chapters; none from a campaign to play, or a server older than the page. */
export async function readAdventure(): Promise<AdventureDocument | undefined>
{
    const body = await readJson<View>("/api/view?adventure=true");
    return body.kind === "adventure" ? body : undefined;
}

/** The adventure of a campaign for writing as its print lays it. */
export async function readPrint(): Promise<AdventurePrint>
{
    const body = await readJson<View>("/api/view?print=true");

    if (body.kind !== "print") {
        throw new Error(t("Only an adventure being written can be printed."));
    }

    return body;
}

/** The player's settings, with their values and what each means (D-341). */
export async function readSettings(): Promise<PlayerSetting[]>
{
    const body = await readJson<View>("/api/view?settings=true");

    return body.kind === "settings" ? body.settings : [];
}

/** The setup as the Setup view shows it (D-370). */
export type SetupView = Extract<View, { kind: "setup"; }>;

/** The campaign's setup: its mode and name, what the next mode needs, and the setup's questions (D-370). */
export async function readSetup(): Promise<SetupView>
{
    const body = await readJson<View>("/api/view?setup=true");

    if (body.kind !== "setup") {
        throw new Error(t("The game gave no setup: reload the page."));
    }

    return body;
}

/** The player's word in the setup (D-370): a choice left to the master, or ready; undefined when it reached the game, else what went wrong. */
export async function sendSetupWord(word: { leave: string; } | { ready: true; }): Promise<string | undefined>
{
    try {
        const response = await fetch("/api/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(word) });
        return response.status === 202 ? undefined : refusalText(await response.json() as Refused, t("It did not reach the game: try again."));
    } catch {
        return t("It did not reach the game: try again.");
    }
}

/** The journal as the Journal section shows it (D-367). */
export type JournalView = Extract<View, { kind: "journal"; }>;

/** The quests the character knows and the story by scenes (D-367); none before there is a player character. */
export async function readJournal(): Promise<JournalView | undefined>
{
    const body = await readPart({ journal: "true" });

    return body.kind === "journal" ? body : undefined;
}

/** What the character knows, its documents and the calendar, as the World section shows them besides the map (D-276). */
export type WorldView = Extract<View, { kind: "world"; }>;

/** What the character knows, its documents and the calendar; none before there is a player character, or from a server older than the page. */
export async function readWorld(): Promise<WorldView | undefined>
{
    const body = await readPart({ world: "true" });

    return body.kind === "world" ? body : undefined;
}

/** One of the player's notes (D-371), as the server keeps it. */
export interface Note
{
    id: string;
    title: string;
    text: string;
    at: string;
    shared?: string;
    /** The page the note is about, written from it (T-505), and the game's date it was last written, which the server gives. */
    page?: string;
    date?: string;
}

/** A note written, new or changed, by its id, with the page it is about; one taken away; one shared with the master. */
export type NoteChange = { id: string; title: string; text: string; page?: string; } | { remove: string; } | { share: string; };

/** The player's notes, the last written first (D-371), and those shared that the master has not heard yet, which may be taken back (D-381). */
export async function readNotes(): Promise<{ notes: Note[]; pending: string[]; }>
{
    const body = await readJson<{ notes: Note[]; pending?: string[]; }>("/api/notes");
    return { notes: body.notes, pending: body.pending ?? [] };
}

/**
 * A past chat of the campaign as the Journal lists it (D-652): its key, when it began, the app it was played in where known, whether the table opened it,
 * and the first words of the story told in it.
 */
export interface PastChat
{
    key: string;
    at: string;
    app?: string;
    table?: true;
    opening?: string;
}

/** The campaign's past chats, the newest first. */
export async function readPastChats(): Promise<PastChat[]>
{
    return (await readJson<{ chats: PastChat[]; }>("/api/past-chats")).chats;
}

/** A message of a past chat as the chat showed it, marked where a load undid it (D-652). */
export type PastMessage = ChatMessage & { undone?: true; };

/** The messages of a past chat, as the chat showed them. */
export async function readPastChat(key: string): Promise<PastMessage[]>
{
    return (await readJson<{ messages: PastMessage[]; }>(`/api/past-chats?${new URLSearchParams({ chat: key })}`)).messages;
}

// The notes reach the game one after another, in the order they were written.
let noting: Promise<unknown> = Promise.resolve();

/**
 * Writes, takes away or shares a note (D-371), after those sent before: undefined when done, else what went wrong. `leaving`, as the page closes, sends it at once,
 * the request outliving the page.
 */
export async function sendNote(change: NoteChange, leaving = false): Promise<string | undefined>
{
    const post = async (): Promise<string | undefined> => {
        try {
            const response = await fetch("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change), keepalive: leaving });
            return response.ok ? undefined : refusalText(await response.json().catch(() => ({})) as Refused, t("The note was not saved: try again."));
        } catch {
            return t("The note was not saved: the game is not connected.");
        }
    };

    if (leaving) {
        return post();
    }

    const sent = noting.then(post);
    noting = sent;
    return sent;
}

/** Takes a note shared back before the master reads it (D-381), after those sent before: done, "read" when it is too late, or undefined when the game is away. */
export async function unshareNote(id: string): Promise<"done" | "read" | undefined>
{
    const post = async (): Promise<"done" | "read" | undefined> => {
        try {
            const response = await fetch("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ unshare: id }) });
            return response.ok ? "done" : response.status === 409 ? "read" : undefined;
        } catch {
            return undefined;
        }
    };

    const sent = noting.then(post);
    noting = sent;
    return sent;
}

/** Sends the master a story for the player character, which they write in its page with the player (D-386): undefined when it reached the game, else what went wrong. */
export async function sendStory(text: string, who: string): Promise<string | undefined>
{
    try {
        const response = await fetch("/api/story", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, who }) });
        return response.ok ? undefined : refusalText(await response.json().catch(() => ({})) as Refused, t("The story did not reach the master: try again."));
    } catch {
        return t("The story did not reach the master: the game is not connected.");
    }
}

/** The story the player sent that the master has not written yet; undefined when none (D-386). */
export async function readStory(who: string): Promise<string | undefined>
{
    const response = await fetch(`/api/story?${new URLSearchParams({ who })}`);
    return response.ok ? ((await response.json()) as { proposed?: string; }).proposed : undefined;
}

/** The campaign's saves, newest first, and what the mode lets the player do with them (D-359). */
export async function readSaves(): Promise<SavesView>
{
    const body = await readJson<View>("/api/view?saves=true");

    if (body.kind !== "saves") {
        throw new Error(t("The game gave no saves: reload the page."));
    }

    return body;
}

/** What the player does with the saves: save now, go back to a save, or start the campaign over, with its name written. */
export type SavesChange = { action: "make"; label?: string; } | { action: "load"; save: number; } | { action: "reset"; campaign: string; to?: ResetPoint; };

/** Saves, goes back to a save or starts the campaign over (D-359): undefined when done, else what went wrong, as the engine says it. */
export async function changeSaves(change: SavesChange): Promise<string | undefined>
{
    try {
        const response = await fetch("/api/saves", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) });

        if (response.status === 202) {
            return undefined;
        }

        return refusalText(await response.json() as Refused, t("It did not reach the game: try again."));
    } catch {
        return t("It did not reach the game: try again.");
    }
}

/** The theme of the campaign's game system (D-528): its CSS, icons and name; nothing when it names none, or refused when it does not pass its checks. */
export async function readGameTheme(): Promise<ShownTheme>
{
    return await readJson<ShownTheme>("/api/theme");
}

/** The game master's avatars this computer has (D-662), the robot first, each as the page draws it, with the system's default among them. */
export async function readAvatars(): Promise<ShownAvatars>
{
    return await readJson<ShownAvatars>("/api/avatar");
}

/** The player's preferences the computer keeps for every device (D-605), with the keys they may have. */
export async function readPrefs(): Promise<SharedPrefs>
{
    return await readJson<SharedPrefs>("/api/prefs");
}

/** Keeps a preference of the player's on the computer that serves the page, for every device (D-605). */
export async function sendPref(key: string, value: string): Promise<void>
{
    try {
        await fetch("/api/prefs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, value }) });
    } catch {
        // The server is away: this browser keeps the preference meanwhile.
    }
}

/** What putting a page of the game system back came to: done, or the page's words for why not, with the engine's code when the page knows it. */
export type PutBackOutcome = { done: true; } | { done: false; error: string; code?: "no-layer" | "scene-open"; };

/**
 * Takes the campaign's change off a page of the game system (D-564), which then reads as the system writes it; the master hears of it by itself. A refusal
 * names the page by `shown`, its name as the player reads it.
 */
export async function putPageBack(page: string, shown: string): Promise<PutBackOutcome>
{
    try {
        const response = await fetch("/api/layer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page }) });

        if (response.status === 202) {
            return { done: true };
        }

        const body = await response.json().catch(() => ({})) as Refused;
        const code = body.code === "no-layer" || body.code === "scene-open" ? body.code : undefined;
        return { done: false, error: refusalText(code === undefined ? body : { ...body, values: { ...body.values, page: shown } }, t("It did not reach the game: try again.")), ...(code === undefined ? {} : { code }) };
    } catch {
        return { done: false, error: t("It did not reach the game: try again.") };
    }
}

/** A page's own text as its author edits it by hand (D-642): its name, its markdown without its fields, and the version it was read at. */
export interface HandText
{
    name: string;
    body: string;
    version: string;
}

/** What a write by hand comes to: the page as written, or why not, with the page's text now when the co-author wrote on it meanwhile. */
export type HandOutcome = { done: HandText; } | { error: string; now?: HandText; };

/** A page's text to edit by hand, while an adventure is written (D-642). */
export function readHandText(page: string): Promise<HandOutcome>
{
    return handRequest(fetch(`/api/page-text?page=${encodeURIComponent(page)}`));
}

/** Writes a page's whole text by hand, over the version read: refused, with its text now, when it changed meanwhile. */
export function writeHandText(page: string, body: string, version: string): Promise<HandOutcome>
{
    return handRequest(fetch("/api/page-text", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page, body, version }) }));
}

/** Gives a page a new name by hand, every link following it. */
export function renameByHand(page: string, to: string): Promise<HandOutcome>
{
    return handRequest(fetch("/api/page-text", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page, to }) }));
}

async function handRequest(sent: Promise<Response>): Promise<HandOutcome>
{
    try {
        const response = await sent;
        const body = await response.json().catch(() => ({})) as Refused & Partial<HandText> & { now?: HandText; };

        if (response.ok && typeof body.body === "string" && typeof body.name === "string" && typeof body.version === "string") {
            return { done: { name: body.name, body: body.body, version: body.version } };
        }

        return { error: refusalText(body, t("It did not reach the game: try again.")), ...(body.now === undefined ? {} : { now: body.now }) };
    } catch {
        return { error: t("It did not reach the game: try again.") };
    }
}

/** The largest picture the page sends, as the engine takes it: 5 MB. */
const largestPicture = 5 * 1024 * 1024;

/** Gives a page the player's own picture (D-572 (3)): undefined when it is the page's now, else why not, in the page's words. */
export async function givePicture(page: string, file: File): Promise<string | undefined>
{
    if (file.size > largestPicture) {
        return refusalText({ code: "picture-big", values: { size: String(largestPicture / 1024 / 1024) } }, "");
    }

    try {
        const response = await fetch(`/api/picture?${new URLSearchParams({ page })}`, {
            method: "POST",
            headers: { "Content-Type": file.type || "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) },
            body: file,
        });

        if (response.ok) {
            return undefined;
        }

        return refusalText(await response.json().catch(() => ({})) as Refused, t("It did not reach the game: try again."));
    } catch {
        return t("It did not reach the game: try again.");
    }
}

/** The largest file the player attaches in the chat with the master, as the engine takes it: 100 MB. */
export const largestAttached = 100 * 1024 * 1024;

/** Sends a file the player attached in the chat to the campaign's inbox (D-589 (4)): its name there, or why not, in the page's words. */
export async function attachFile(file: Blob, name: string): Promise<{ file: string; } | { error: string; }>
{
    try {
        const response = await fetch("/api/inbox", {
            method: "POST",
            headers: { "Content-Type": file.type || "application/octet-stream", "X-File-Name": encodeURIComponent(name) },
            body: file,
        });
        const body = await response.json().catch(() => ({})) as Refused & { file?: string; };
        return response.ok && body.file !== undefined ? { file: body.file } : { error: refusalText(body, t("It did not reach the game: try again.")) };
    } catch {
        return { error: t("It did not reach the game: try again.") };
    }
}

/** Exports the campaign as an adventure, as it was at its start (ADV-7): the address to download its .zip from, or what went wrong. */
export async function exportCampaign(credits: { author?: string; license?: string; }): Promise<{ download: string; file: string; } | { error: string; }>
{
    try {
        const response = await fetch("/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(credits) });
        const body = await response.json().catch(() => ({})) as Refused & { file?: string; };
        return body.file === undefined ? { error: refusalText(body, t("It did not reach the game: try again.")) } : { download: `/api/export?file=${encodeURIComponent(body.file)}`, file: body.file };
    } catch {
        return { error: t("It did not reach the game: try again.") };
    }
}

/** A change of one of the player's settings: a value, or an item added to a list or taken off it. */
export type SettingChange = { setting: string; value: string; } | { setting: string; add: string; } | { setting: string; remove: string; };

// The player's changes reach the game one after another, in the order they were made.
let changing: Promise<unknown> = Promise.resolve();

/** Changes one of the player's settings (D-341), after those sent before: undefined when done, else what went wrong, as the engine says it. */
export async function changeSetting(change: SettingChange): Promise<string | undefined>
{
    const sent = changing.then(() => sendChange(change));
    changing = sent;
    return sent;
}

async function sendChange(change: SettingChange): Promise<string | undefined>
{
    try {
        const response = await fetch("/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) });

        if (response.status === 202) {
            return undefined;
        }

        return refusalText(await response.json() as Refused, t("The change did not reach the game: try again."));
    } catch {
        return t("The change did not reach the game: try again.");
    }
}

/** What the master asks the player now, null when nothing; with nothing, the card a package's last question left (D-507). */
export async function readAsked(): Promise<AskedNow>
{
    const response = await fetch("/api/asked");
    return await response.json() as AskedNow;
}

/** Closes a package's card once told (D-507), for every page and every reading after; a server away keeps it, closed on this page alone. */
export async function closeCard(key: string): Promise<void>
{
    try {
        await fetch("/api/card", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ close: key }) });
    } catch {
        // Closed here; another page may still show it.
    }
}

/** Tells the server whether this page is seen now (D-455); a page that cannot tell it is taken as seen. */
export async function sendSeen(page: string, seen: boolean): Promise<void>
{
    try {
        await fetch("/api/seen", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page, seen }) });
    } catch {
        // The server is away: it asks nothing meanwhile.
    }
}

/**
 * The player's answer to what the master asks, a button by its place, their own words (ASK-10), a square of the map (ASK-11) or a die of a rest to spend
 * (ASK-14): true when it counted, false when the master no longer asks it. It goes after the points given to the roll, however fast the click.
 */
export async function answer(asked: string, reply: number | string | { square: string; } | { cards: number[]; } | { spend: string; }): Promise<boolean>
{
    await giving;
    const body = typeof reply === "number" ? { asked, choice: reply } : typeof reply === "string" ? { asked, text: reply } : { asked, ...reply };
    const response = await fetch("/api/answer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return response.status === 202;
}

// The points given to a roll reach the game one after another, before its answer.
let giving: Promise<unknown> = Promise.resolve();

/** How many points of a counter the player spends on the roll asked (ASK-18), which the question keeps until its answer: whether the game took them. */
export function givePoints(asked: string, points: number): Promise<boolean>
{
    const sent = giving.then(async () => {
        const response = await fetch("/api/answer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ asked, points }) });
        return response.status === 202;
    }).catch(() => false);
    giving = sent;
    return sent;
}

/** The choices the master prepared for the player (D-556), and whether the player rolls their own dice. */
export async function readChoices(): Promise<ChoicesNow>
{
    return await readJson<ChoicesNow>("/api/choices");
}

/** What the player does with a set of choices: the options picked for one, the option that rolls, with the faces of their own dice, or the confirm with their sentence. */
export type ChoicesChange = { id: string; item: number; answer: string[]; } | { id: string; item: number; roll: string; faces?: number[]; } | { id: string; confirm: true; said: string; };

// The player's choices reach the game one after another, in the order they were made.
let choosing: Promise<unknown> = Promise.resolve();

/** Sends a change of a set of choices, after those sent before: the choices as they are now, "changed" when the game turned it down, or undefined when the game is away. */
export async function changeChoices(change: ChoicesChange): Promise<ChoicesNow | "changed" | undefined>
{
    const sent = choosing.then(async () => {
        try {
            const response = await fetch("/api/choices", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) });
            return response.ok ? await response.json() as ChoicesNow : response.status === 409 ? "changed" as const : undefined;
        } catch {
            return undefined;
        }
    });
    choosing = sent;
    return sent;
}

/** The sentences said on the page that the master has not heard yet, those heard lately, and whether this chat hears one at once (D-495). */
export async function readActs(): Promise<ActsShown>
{
    const response = await fetch("/api/act");

    if (!response.ok) {
        throw new Error(t("It did not reach the game: try again."));
    }

    return await response.json() as ActsShown;
}

/** Says a sentence to the master (D-495), with the thing of the sheet it starts from (T-218): its id, with how the sentences stand now; else what went wrong. */
export async function sayAct(text: string, item?: string): Promise<{ id: string; shown: ActsShown; } | { error: string; }>
{
    try {
        const response = await fetch("/api/act", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item === undefined ? { text } : { text, item }) });
        const body = await response.json().catch(() => ({})) as ActsShown & { id?: string; error?: string; };
        return response.status === 202 && body.id !== undefined ? { id: body.id, shown: body } : { error: body.error ?? t("It did not reach the game: try again.") };
    } catch {
        return { error: t("It did not reach the game: try again.") };
    }
}

/** Takes a sentence back before the master hears it: how the sentences stand now, "heard" when it is too late, or undefined when the game is away. */
export async function withdrawAct(id: string): Promise<ActsShown | "heard" | undefined>
{
    try {
        const response = await fetch("/api/act", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ withdraw: id }) });
        return response.status === 409 ? "heard" : response.ok ? await response.json() as ActsShown : undefined;
    } catch {
        return undefined;
    }
}

/** The table's chat with the master as it is now (D-582); no table where the server keeps none, or knows no such address. */
export async function readMaster(): Promise<MasterNow>
{
    const response = await fetch("/api/master");
    return response.ok ? await response.json() as MasterNow : { table: false };
}

/**
 * What the page asks of an AI app, in the chat and in the launcher alike: to sign in to it, the browser opening its page, or to stop waiting for that; to
 * install it; to update it; to look at the apps again, as when the player comes back to the window.
 */
export type HostWish = { signIn: { host: string; cancel?: true; }; } | { install: { host: string; }; } | { update: { host: string; }; } | { hosts: true; };

/** What quiet words of the page's ask, which the chat shows as a line of the table's: a picture of a page (T-328), what the adventure lacks, of a page or all. */
export type SayNote = { code: "picture-asked"; page: string; } | { code: "lack-asked"; page?: string; } | { code: "check-asked"; page: string; };

/**
 * What the page asks of the table's chat with the master: to open one, taking up the last unless fresh, the player's words, to stop the turn, to close it,
 * another model for the open chat between two turns; and what it asks of an app.
 */
export type MasterWish =
    | { open: ChatChoice & { fresh: boolean; }; }
    | { say: string; files?: string[]; quiet?: true; note?: SayNote; speaker?: string; }
    | { stop: true; }
    | { close: true; }
    | { renew: true; }
    | { model: { model: string; effort?: string; }; }
    | HostWish;

/** Asks it of the chat: the chat as it is after, and, when the table refuses or the game is away, why, in the page's words, with its code where it has one. */
export async function changeMaster(wish: MasterWish): Promise<{ shown?: MasterNow; error?: string; code?: string; }>
{
    try {
        const response = await fetch("/api/master", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(wish) });
        const { error, code, values, ...shown } = await response.json().catch(() => ({})) as Partial<MasterNow> & Refused;
        return {
            ...(shown.table === undefined ? {} : { shown: shown as MasterNow }),
            ...(response.ok ? {} : { error: refusalText({ error, code, values }, t("It did not reach the game: try again.")), ...(code === undefined ? {} : { code }) }),
        };
    } catch {
        return { error: t("It did not reach the game: try again.") };
    }
}

/**
 * The way in for the player's phone on the home network (T-317, D-597), as this page may see it: whether this page is a paired device's, whether it is open,
 * whether the computer is on no home network, and, to the computer alone, the devices paired and, while it is open, the address that pairs one, which its
 * code gives, the door's own, which a paired device keeps, and whether it is at another port this time.
 */
export interface PhoneNow
{
    phone: boolean;
    open: boolean;
    offline?: true;
    link?: string;
    address?: string;
    moved?: true;
    devices?: { name: string; paired: string; seen: string; }[];
}

/** The way in for the phone as it is now; undefined where the dashboard does not tell of it. */
export async function readPhone(): Promise<PhoneNow | undefined>
{
    try {
        const response = await fetch("/api/phone");
        return response.ok ? await response.json() as PhoneNow : undefined;
    } catch {
        return undefined;
    }
}

/** Opens or closes the way in for the phone: how it is after, as when the computer turned out to be on no home network, or what went wrong. */
export function changePhone(open: boolean): Promise<{ shown: PhoneNow; } | { problem: string; }>
{
    return askPhone({ open });
}

/** Forgets the devices paired (D-597): how the way in is after, or what went wrong. */
export function forgetPhones(): Promise<{ shown: PhoneNow; } | { problem: string; }>
{
    return askPhone({ forget: true });
}

/** What the computer asks of the way in for the phone, and how it is after. */
async function askPhone(change: { open: boolean; } | { forget: true; }): Promise<{ shown: PhoneNow; } | { problem: string; }>
{
    try {
        const response = await fetch("/api/phone", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) });
        const body = await response.json().catch(() => ({})) as Partial<PhoneNow> & Refused;

        if (response.ok) {
            return { shown: body as PhoneNow };
        }

        // Said by its code, as a door that could not open; what has none, in the page's own words, never the engine's.
        return body.code === "offline" ? { shown: { phone: false, open: false, offline: true } } : { problem: refusalText({ code: body.code, values: body.values }, t("It did not reach the game: try again.")) };
    } catch {
        return { problem: t("It did not reach the game: try again.") };
    }
}

/** How each number of a group of someone's sheet is made, by field: what view gives for Page#Group. */
export async function readExplanations(member: string, group: string, items: string[] = []): Promise<Map<string, string[]>>
{
    const section = await readView(`${member}#${group}`);
    return section.kind === "section" ? explanations(section.lines, items) : new Map();
}

/**
 * "insight +5: wis-mod +3, proficiency +2" as insight → [wis-mod +3, proficiency +2]; a line without what it came from tells nothing more. A line of one of
 * the group's things, "Rifle: attack 8: skill 8, bonus 0; damage 5d6", as Rifle/attack → [skill 8, bonus 0].
 */
export function explanations(lines: string[], items: string[] = []): Map<string, string[]>
{
    return new Map(lines.flatMap((line): [string, string[]][] => {
        const item = items.find((name) => line.startsWith(`${name}: `));

        if (item !== undefined) {
            return [...explanations(line.slice(item.length + 2).split("; "))].map(([field, parts]) => [`${item}/${field}`, parts]);
        }

        const colon = line.indexOf(": ");
        const field = line.split(" ")[0];
        return colon < 0 ? [] : [[field, line.slice(colon + 2).split(", ")]];
    }));
}

/** Runs a command of an extension marked for the player (D-510), as its page code asks: what it said; it throws what went wrong, as the engine says it. */
export async function runCommand(command: string, input: Record<string, unknown> = {}): Promise<string>
{
    const response = await fetch("/api/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command, input }) });
    const body = await response.json().catch(() => ({})) as { text?: string; error?: string; };

    if (!response.ok || body.error !== undefined) {
        throw new Error(body.error ?? `${command} did not run (${response.status})`);
    }

    return body.text ?? "";
}

/**
 * What the server answers at an address, as JSON: it throws what the server says went wrong, or, when the game cannot be reached or answers no JSON, says so
 * in the page's words rather than the browser's.
 */
export async function readJson<T>(address: string): Promise<T>
{
    let body: unknown;

    try {
        body = await (await fetch(address)).json();
    } catch {
        throw new Error(t("It did not reach the game: try again."));
    }

    if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "string") {
        throw new Error(body.error);
    }

    return body as T;
}
