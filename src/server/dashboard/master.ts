// The chat with the master in the page, where the campaign's table keeps one: what the page shows of it, and the player's words, stop, open and close.
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { findCampaign } from "../../campaign/index.ts";
import { campaignWorld } from "../../commands/shared/campaign/world.ts";
import type { ShownGrid, ShownPlace } from "../../commands/view/place/index.ts";
import type { ShownRoll } from "../../commands/view/result.ts";
import { rollLine } from "../../commands/view/story.ts";
import { type SightNow, view } from "../../commands/view/view.ts";
import { type HostId, hostIds } from "../../core/hosts.ts";
import { readLog } from "../../core/log.ts";
import { type RefusalBody, refusalBody, refusalWords } from "../../core/refusal.ts";
import { withFiles } from "../../core/store.ts";
import { comparableText } from "../../core/text.ts";
import type { HostAccess } from "../../helpers/index.ts";
import { type EndCode, isHostName, type ToolKind } from "../../master/index.ts";
import { isInParty, playerCharacters } from "../../pages/index.ts";
import { readBody, sendJson } from "../page/index.ts";
import { attachedFiles, mostAttached, type Sent, wordsWithFiles } from "./inbox.ts";
import type { Served } from "./index.ts";

/** What the page asks of an AI app: its sign-in started, or cancelled; its installation; its update; a look again at each one's account. */
export type HostWish = { signIn: { host: HostId; cancel?: true; }; } | { install: { host: HostId; }; } | { update: { host: HostId; }; } | { hosts: true; };

/**
 * What the page needs of the table's chat with the master. What it refuses is told as a refusal: the engine's words, and their code with its values, for the
 * page to say them in its own language; with `signin` the page offers the sign-in for a host not signed in.
 */
export interface PageMaster
{
    shown(): PageChat;
    /** Opens a chat; why not, where it cannot. */
    open(choice: { host: HostId; model: string; effort?: string; fresh?: boolean; }): RefusalBody | undefined;
    /** What the page asks of an AI app; why not. Missing where the table cannot sign in or install. */
    hostWish?(wish: HostWish): RefusalBody | undefined;
    /** Another model, and effort where given, for the open chat between two turns; why not. */
    changeModel?(model: string, effort?: string): RefusalBody | undefined;
    /** A new chat in the same host and model, after a last turn of the master's the page never shows; why not. */
    renew?(): RefusalBody | undefined;
    /**
     * The player's words to the master; the page keeps `shown` where given, as the sentence without what was added to it, and the names of the `files` the
     * player attached to it, in the campaign's inbox; `quiet` words, the page's own sentence as Begin sends, go to the master alone, never in the chat; with
     * them, `note` is a line of the table's the chat keeps once the master's turn begins, as what the page asked of them. `speaker`, the player character
     * who speaks, where more than one plays: the table puts their name in front of the words for the master, and keeps it with them (T-273).
     */
    say(text: string, shown?: string, files?: string[], quiet?: boolean, note?: { text: string; mark: LineMark; }, speaker?: string): "sent" | "busy" | "closed";
    stop(): void;
    close(): void;
    active(): boolean;
    /** A page listens to the server's events, as `/events` opens. */
    listened?(): void;
    /** A question of the master's waits on the page: the chat keeps it after what the master wrote so far; `answer` settles it with the player's own words, where it takes them. */
    askBegins(question: ChatQuestion, answer?: (words: string) => void): void;
    /** The question `id` ended: answered, with the answer in words, or left without one. */
    askEnds(id: string, answer?: string): void;
    /** A roll the player may see was made: the chat keeps it, in words and as the Rolls card gets it. */
    rolled(text: string, roll: ShownRoll): void;
    /**
     * The first roll of the player's in the turn that runs whose mark, [roll id], was handed to the master and its words do not hold yet. Given a fourth time,
     * it is nothing instead, and that roll is no longer owed: a master that cannot write the mark is never refused for ever.
     */
    untold?(told?: string): { id: string; check?: string; } | undefined;
    /** Whether the turn that runs is one the player never sees, as the master's last before a new chat. */
    unseen?(): boolean;
    /** Whether the master's words since the player's last, `told` about to be shown with them, tell some story: false while they tell none, a few times at most. */
    storyTold?(told?: string): boolean;
    /** A command handed the master the mark of the player's roll `id`: from then on the roll is the master's to tell in this turn. */
    owed?(id: string): void;
    /** A fight's turn told in the scene next that ends it (SCN-12): shown as the master's words of that turn, what they write next beginning the next, once what it returns is called. */
    turnTold?(told: string): () => void;
    askTold?(told: string): void;
    /** Whether the master's turn runs. */
    inTurn?(): boolean;
    /** The game went back to `save` (T-512): whether the table opens the new chat itself, as the turn ends or at once between turns. */
    wentBack?(save: string): boolean;
    /** When the first of the chats began that the open one goes on from, renewed or gone back to a save, in milliseconds; none where it took no chat's place. */
    goesOnSince?(): number | undefined;
}

/** A question of the master's as the page's bar shows it: its text and title, and its buttons. */
export interface ChatQuestion
{
    id: string;
    text: string;
    title?: string;
    options: string[];
}

/**
 * The chat as the page reads it: the hosts it may open in, the campaign's last choice and whether a chat of it can be taken up, the open chat with the model
 * chosen and the host's own name for the one it runs, whether it was cut short as the table that wrote it ended or was taken up with nothing said in it yet,
 * how its turn stands and whether the player's words now answer the question that waits, its messages, and whether a chat opened by hand plays the campaign.
 * Each host comes with its account, its sign-in and its installation where the table knows them; the open chat says when its model changes between turns,
 * the efforts of the model it runs where the host says them only once it is chosen, and the code of why it ended where it has one. `memory`, the tokens
 * in the master's context toward the point at which the host summarizes it; `renewing`, while the master's last turn before a new chat runs.
 */
export interface PageChat
{
    hosts: ({
        id: string;
        name: string;
        ready: boolean;
        found: boolean;
        model: string;
        efforts: string[];
        models: { id: string; name: string; about?: string; efforts: string[]; advised?: true; metered?: true; group?: string; }[];
    } & Partial<HostAccess>)[];
    last?: { host: string; model: string; effort?: string; resumable: boolean; };
    chat?: {
        host: string;
        model: string;
        effort?: string;
        runs?: string;
        efforts?: string[];
        cutShort?: true;
        takenUp?: true;
        state: "idle" | "turn" | "ended";
        /** Why it ended, in the engine's words; beside them their code and its values, as the host's driver gives them, for the page's own words. */
        why?: string;
        code?: EndCode;
        values?: Record<string, string>;
        /** The tool the master uses now, its kind and, for a command of the rpg server, the action it is called with; in a turn, whether the master wrote yet. */
        tool?: string;
        toolKind?: ToolKind;
        action?: string;
        writes?: boolean;
        /** A character is speaking for themselves (D-681), by the name the player knows them by, where they do. */
        speaks?: { name?: string; };
        answers?: true;
        changes?: true;
        memory?: { used: number; limit: number; };
        renewing?: true;
    };
    messages: PageMessage[];
    /** The player's view as the master passed a fight's turn they go on to tell, until the turn's first message carries it (T-408). */
    passed?: TurnSight;
    elsewhere: boolean;
    /** The file of the table's log on this computer, where it keeps one: what the page names with a chat that ended by an error, for a report. */
    log?: string;
}

/**
 * A message of the chat: words of the player's, the master's or the table's, a line of the table marked with what it says; a question of the master's and
 * how it ended; a roll the player may see. `work`, the master's words with a call after them, their work and no story (T-511). `speaker`, the player
 * character who said the player's words, where more than one plays (T-273). `voice`, the character whose own chat wrote these words of the story, and
 * `unheard`, by a character's page, what of a message they did not hear (D-681): kept in the campaign, `unheard` and the page never sent. `fightTurn` marks the first message of a fight's turn the master passed to after telling the one before (T-402);
 * `sight`, beside it, the player's view as that one passed, which the page shows while it holds this one back (T-408).
 */
export type PageMessage =
    & (
        | ({ id: number; from: "player" | "master" | "table"; text: string; marks?: StoryMarks; files?: string[]; work?: true; speaker?: string; voice?: Voiced; unheard?: Record<string, string[]>; } & LineMark)
        | { id: number; from: "asked"; text: string; title?: string; options: string[]; state: "waiting" | "answered" | "left"; answer?: string; }
        | { id: number; from: "roll"; text: string; roll: ShownRoll; }
    )
    & { fightTurn?: true; sight?: TurnSight; };

/**
 * Who wrote a passage of the story in a chat of their own (D-681): the name the player knows them by, where they do; and for the campaign alone, never the
 * page, their page's name and what they kept to themselves.
 */
export interface Voiced
{
    shown?: string;
    page?: string;
    keeps?: string;
}

/**
 * The player's view as a turn of a fight passed (T-408): the party, the open scene, the master's face, and of the place who is there, where they stand on
 * its map and who is on each of its levels; the player character in the foreground, with more. `turn`, by which the page reads the sheet and the packages' widgets as that turn left them
 * (T-644).
 */
export type TurnSight = Omit<SightNow, "place"> & { turn?: number; place?: Pick<ShownPlace, "name" | "here" | "levels"> & { at?: ShownGrid["at"]; reach?: string[]; }; };

/**
 * What a line of the table about the master's model says beside its English, for a page that draws it quietly and in its own language: `model`, the
 * model changed to, as the page names it, with its effort, or with `dropped` where the effort before was left as that model takes none such; `model-kept`,
 * a change the app did not take, `asked` the model asked and `model` the one that stays.
 */
export type ModelMark = { code?: "model" | "model-kept"; model?: string; asked?: string; effort?: string; dropped?: true; };

/**
 * What any line of the table says beside its English, for a page that says it in its own language: its code, and the code's `values`; what is not the
 * table's own, as a host's words or a tool's name, travels as it is in a value. The lines about the master's model keep their own fields, as ModelMark says.
 */
export type LineMark = Omit<ModelMark, "code"> & { code?: string; values?: Record<string, string>; };

/**
 * What the engine's marks in a master's message stood for once it was complete (D-586), kept with it so that it keeps the values of then: each clock on the
 * table it marks, by the page as the mark names it, with the name written for the player; the turns as the player's view gives them, with no round in a game
 * without rounds.
 */
export type StoryMarks = { clocks?: MarkedClock[]; turns?: MarkedTurns; };
export type MarkedClock = { page: string; name: string; value: number; max: number; };
export type MarkedTurns = { order: string[]; turn: string; round?: number; };

// How long the player's words may be, and a body that holds them, every character escaped.
const mostWords = 20_000;
const mostBody = mostWords * 6 + 1024;

// What the page reads where it has no table, or one that cannot do what it asks; and of the player's words that find no chat, or the master busy.
const noTable = refusalWords("The chat with the master in the page needs the campaign's table: start it with rpg table in the campaign's folder.", "no-table");
const noAccess = refusalWords("This page cannot sign in to the AI apps or install them: open the campaign from RPG Engine, then try again.", "no-access-page");
const noChat = refusalWords("No chat with the master is open.", "no-chat");
const answering = refusalWords("The master is still answering: wait, or stop the turn.", "master-answering");
const noRenew = refusalWords("This page cannot start a new chat with the master: close the chat, then open a new one.", "no-renew");
// A question waits that the player's own words do not answer, as the dice of a rest.
// Words that begin with a slash and a letter are a command to the master's app, which would run it, as /compact or /model (T-421): never sent. The page
// does its own commands, and says what it does not know; this keeps any other way of saying words from reaching the app with one.
const slashWord = (words: string): string | undefined => /^\/([a-z][\w-]*)/i.exec(words.trimStart())?.[1]?.slice(0, 40);
const hostCommand = (name: string): RefusalBody => refusalWords(`/${name} is not a command of the chat: type / to see them.`, "host-command", { name });
const questionWaits = refusalWords("The master asks a question its buttons answer: answer it there.", "question-waits");
// Who speaks, where more than one character plays: one of the living player characters, by name (T-273).
const noSpeaker = (name: string, names: string[]): RefusalBody => refusalWords(`${name} is not a player character of this campaign: choose who speaks among ${names.join(", ")}.`, "speaker-unknown", { name, names: names.join(", ") });

// What the page's quiet words ask, which the chat keeps as a line of the table's, by a code the page says in its language: a picture of a page (T-328), or
// what the adventure lacks, of a page or of the whole, or the check of a page its author wrote by hand (D-642).
const pageName = z.string().trim().min(1).max(300);
const noteAsked = z.discriminatedUnion("code", [
    z.object({ code: z.literal("picture-asked"), page: pageName }).strict(),
    z.object({ code: z.literal("lack-asked"), page: pageName.optional() }).strict(),
    z.object({ code: z.literal("check-asked"), page: pageName }).strict(),
]);

// A host the engine knows, by its id; a model's name, blank for the table to refuse in words, else one the host's program may take.
const hostAsked = z.enum(hostIds as [HostId, ...HostId[]]);
const modelAsked = z.string().min(1).max(200).refine((model) => model.trim() === "" || isHostName(model));

const asked = z.union([
    // The player's words, which may be none where files go with them: the files' names in the campaign's inbox, as the page sent them there; `quiet`, the
    // page's own sentence, as Begin sends, which the chat does not show, with the note of what it asks, which the chat shows; `speaker`, the player
    // character who speaks them, where more than one plays.
    z.object({
        say: z.string().transform((text) => text.trim()).pipe(z.string().max(mostWords)),
        files: z.array(z.string().min(1).max(300)).max(mostAttached).optional(),
        quiet: z.literal(true).optional(),
        note: noteAsked.optional(),
        speaker: z.string().trim().min(1).max(200).optional(),
    }).strict()
        .refine((wish) => (wish.say !== "" || (wish.files ?? []).length > 0) && (wish.note === undefined || wish.quiet === true) && (wish.speaker === undefined || wish.quiet !== true)),
    z.object({ stop: z.literal(true) }).strict(),
    z.object({
        open: z.object({ host: hostAsked, model: modelAsked, effort: z.string().min(1).max(100).optional(), fresh: z.boolean().optional() }).strict(),
    }).strict(),
    z.object({ close: z.literal(true) }).strict(),
    z.object({ renew: z.literal(true) }).strict(),
    z.object({ model: z.object({ model: modelAsked, effort: z.string().min(1).max(100).optional() }).strict() }).strict(),
    z.object({ signIn: z.object({ host: hostAsked, cancel: z.literal(true).optional() }).strict() }).strict(),
    z.object({ install: z.object({ host: hostAsked }).strict() }).strict(),
    z.object({ update: z.object({ host: hostAsked }).strict() }).strict(),
    z.object({ hosts: z.literal(true) }).strict(),
]);

/** The table's line for what the page asked the master: a picture, which they make without a word; what the adventure lacks, which they answer. */
function noteLine(note: z.infer<typeof noteAsked>): { text: string; mark: LineMark; }
{
    if (note.code === "picture-asked") {
        return { text: `A picture of ${note.page} was asked for from the dashboard: it shows there when it is ready.`, mark: { code: note.code, values: { page: note.page } } };
    }

    return note.page === undefined
        ? { text: "The author asked the co-author what the adventure lacks.", mark: { code: note.code } }
        : { text: `The author asked the co-author what ${note.page} lacks.`, mark: { code: note.code, values: { page: note.page } } };
}

/** The chat as the page shows it; `table: false` where no table keeps one. */
export function masterNow(response: ServerResponse, served: Served): void
{
    sendJson(response, 200, served.master === undefined ? { table: false } : shown(served.master));
}

/**
 * What the page asks of the chat: the player's words, stop the turn, open a chat, close it or renew it, another model for it; or of an AI app: its sign-in, its
 * installation, a look again. Each answered with the chat as it is after it; how a sign-in or an installation goes on reaches the page as the chat's change.
 */
export async function changeMaster(request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const parsed = asked.safeParse(await readBody(request, mostBody));

    if (!parsed.success) {
        sendJson(response, 400, {
            error: `Send { say, files?, speaker? } with the player's words, up to ${mostWords} characters, the files they attached and the character who speaks, { stop: true }, `
                + "{ open: { host, model, effort?, fresh? } }, { close: true }, { renew: true }, "
                + "{ model: { model, effort? } }, { signIn: { host, cancel? } }, { install: { host } }, { update: { host } } or { hosts: true }.",
        });
        return;
    }

    const master = served.master;

    if (master === undefined) {
        sendJson(response, 409, noTable);
        return;
    }

    const wish = parsed.data;

    if ("say" in wish) {
        const attached = attachedOf(served, wish.files ?? []);

        if (!Array.isArray(attached)) {
            sendJson(response, 409, { ...attached, ...shown(master) });
            return;
        }

        const slash = wish.quiet === true ? undefined : slashWord(wish.say);

        if (slash !== undefined) {
            sendJson(response, 409, { ...hostCommand(slash), ...shown(master) });
            return;
        }

        const speaker = wish.speaker === undefined ? undefined : await speakerOf(served, wish.speaker);

        if (typeof speaker === "object") {
            sendJson(response, 409, { ...speaker, ...shown(master) });
            return;
        }

        const note = wish.note === undefined ? undefined : noteLine(wish.note);
        const said = master.say(wordsWithFiles(wish.say, attached), wish.say, attached.map((file) => file.name), wish.quiet === true, note, speaker);
        const refused = { busy: served.asked === undefined ? answering : questionWaits, closed: noChat };
        sendJson(response, said === "sent" ? 202 : 409, said === "sent" ? shown(master) : { ...refused[said], ...shown(master) });
    } else if ("open" in wish) {
        answered(response, master, master.open(wish.open));
    } else if ("renew" in wish) {
        answered(response, master, master.renew === undefined ? noRenew : master.renew());
    } else if ("model" in wish) {
        answered(response, master, master.changeModel === undefined ? noChange(master) : master.changeModel(wish.model.model, wish.model.effort));
    } else if ("signIn" in wish || "install" in wish || "update" in wish || "hosts" in wish) {
        answered(response, master, master.hostWish === undefined ? noAccess : master.hostWish(wish));
    } else {
        if ("stop" in wish) {
            master.stop();
        } else {
            master.close();
        }

        sendJson(response, 200, shown(master));
    }
}

/**
 * What tells the table's chat the rolls the player may see made since the last look, as the Rolls card gets them; never a hidden one. One look at a time;
 * the first only notes where the log stands, as do looks with no chat open. None where no table keeps a chat.
 */
export function rollTeller(served: Served): () => Promise<void>
{
    // The last roll the player may see that was looked at, by id, empty with none yet; and the look under way.
    let seen: string | undefined;
    let looking: Promise<void> = Promise.resolve();

    const look = async (): Promise<void> => {
        const ids = await publicRolls(served);
        // A log gone back, as after a load, holds no new roll.
        const from = seen === undefined ? ids.length : seen === "" ? 0 : ids.includes(seen) ? ids.lastIndexOf(seen) + 1 : ids.length;
        seen = ids.at(-1) ?? "";
        await tellNewRolls(served, ids.length - from);
    };

    return () => {
        if (served.master !== undefined) {
            looking = looking.then(look).catch(() => undefined);
        }

        return looking;
    };
}

/** The files the player attached, as the inbox holds them; why not, where one is not there any more. */
function attachedOf(served: Served, names: string[]): Sent[] | RefusalBody
{
    try {
        return attachedFiles(served, names);
    } catch (error) {
        return refusalBody(error);
    }
}

/** The living player character named `name`, by the name their page has; why not, where none is. */
async function speakerOf(served: Served, name: string): Promise<string | RefusalBody>
{
    await served.session.ready();
    return withFiles(served.session, () => {
        const root = findCampaign(served.context.folder);
        const players = root === undefined ? [] : playerCharacters(campaignWorld(root, served.context)).filter(isInParty);
        return players.find((player) => comparableText(player.name) === comparableText(name))?.name ?? noSpeaker(name, players.map((player) => player.name));
    });
}

/** The chat as it is after a wish, or why the table refused it: the words, with their code and values, and the chat as it stands. */
function answered(response: ServerResponse, master: PageMaster, refused: RefusalBody | undefined): void
{
    sendJson(response, refused === undefined ? 200 : 409, refused === undefined ? shown(master) : { ...refused, ...shown(master) });
}

function shown(master: PageMaster): { table: true; } & PageChat
{
    return { table: true, ...master.shown() };
}

/** The ids of the log's rolls the player may see, in order. */
async function publicRolls(served: Served): Promise<string[]>
{
    await served.session.ready();
    return withFiles(served.session, () => {
        const root = findCampaign(served.context.folder);
        return root === undefined ? [] : readLog(root).filter((entry) => entry.type === "roll" && entry.visibility === "public").map((entry) => entry.id);
    });
}

/** The last `fresh` rolls the player may see, told to the table's chat while one is open, as the Rolls card gets them. */
async function tellNewRolls(served: Served, fresh: number): Promise<void>
{
    if (fresh === 0 || served.master?.active() !== true) {
        return;
    }

    const result = await view.run(view.input.parse({ rolls: String(fresh) }), { ...served.context, texts: served.texts });

    for (const roll of result.kind === "overview" ? result.rolls : []) {
        served.master.rolled(rollLine(roll), roll);
    }
}

/** Why this page cannot change the open chat's model: the player disconnects its app and opens the chat again; with no chat open, that none is. */
function noChange(master: PageMaster): RefusalBody
{
    const shown = master.shown();
    const chat = shown.chat;

    if (chat === undefined) {
        return noChat;
    }

    const host = shown.hosts.find((one) => one.id === chat.host)?.name ?? chat.host;
    return refusalWords(`This page cannot change the model of an open chat: disconnect ${host}, then open the chat with another model.`, "no-model-change-page", { host });
}
