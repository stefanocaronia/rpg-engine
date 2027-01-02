// What the table's chat holds between two calls, in one object each of its parts is given: the values that were once the chat's own variables.
import { randomBytes } from "node:crypto";
import type { HostId } from "../../../core/hosts.ts";
import { refusalWords } from "../../../core/refusal.ts";
import { type AccessKeeper, accessKeeper } from "../../../helpers/index.ts";
import { askModels, hostProgram, masterDriver, type ModelKeeper, modelKeeper, openMaster, traceVariable } from "../../../master/index.ts";
import type { TurnSight } from "../../dashboard/index.ts";
import { hostPlayedIn, type LastChat, readLastChat } from "../last-chat.ts";
import type { AskedMessage, ChatMessage, OpenChat, TableChatOptions } from "./types.ts";
import type { VoiceChats } from "./voices/chats.ts";

/** The table's chat between two calls: what it takes from outside, and every value its parts read and change. */
export interface ChatState
{
    options: TableChatOptions;
    openMaster: typeof openMaster;
    driverOf: typeof masterDriver;
    now: () => number;
    newToken: () => string;
    /** The file the host's lines are copied to, for whoever looks into a problem: none unless the table's environment names one. */
    trace: string | undefined;
    messages: ChatMessage[];
    lastId: number;
    /** When the master's last turn ended, in milliseconds: how long the player was away is counted from there (TIM-9). */
    answeredAt?: number;
    last: LastChat | undefined;
    chat: OpenChat | undefined;
    /** The master's question that waits for the player, and what answers it with the player's own words, where it takes them. */
    waiting: { id: string; message: AskedMessage; answer?: (words: string) => void; } | undefined;
    /** The hosts whose program is on this computer, each with its file as it was then. */
    found: { at: number; hosts: Map<HostId, string>; } | undefined;
    /** Every token given to a host in this process. */
    tokens: Set<string>;
    /** The campaign's file of the chat whose messages these are, and whether a page came yet, the first of which takes up the last chat. */
    flow: string | undefined;
    pageCame: boolean;
    /** The last chat while it waits for its host's models before it is taken up. */
    takingUp: LastChat | undefined;
    // What the next write brings to the file first: a new line after a torn one, the questions it left waiting now left. Whether the chat taken up was cut
    // short as its table ended, until the next turn begins; and whether the player's words are being sent, a turn that ends meanwhile told after them.
    mend: boolean;
    corrected: ChatMessage[];
    cutShort: boolean;
    sending: { ended: boolean; } | undefined;
    /** The id of the player's words that began the turn that runs: the rolls and the master's words after it are the turn's. */
    turnFrom: number | undefined;
    /** The player's rolls of the turn whose mark a command handed the master, and how many times each was given as untold. */
    owedRolls: Set<string>;
    untoldTimes: Map<string, number>;
    /** How many times in the turn a question was found with no story of the master's before it. */
    unstoried: number;
    // The fight's turn that runs, as the master tells it (T-402): the id after which their words are of it, how many times in a row it was found untold,
    // and whether the next message of the master's, a roll or a question begins the next turn, with the player's view as the one told passed (T-408); the
    // turn whose line a message of the master's already opened, as the hand-back to the player, so that the one told at its end has none (SCN-12).
    fightTurn: { from?: number; untold: number; next: boolean; sight?: TurnSight | undefined; lined?: string | undefined; };
    /** The models each host offers, asked of it in the campaign's folder. */
    models: ModelKeeper;
    /** Each host's account, looked at in the background; once it changes, as an installation ended, whether each host is on this computer is looked at again. */
    access: AccessKeeper | undefined;
    /** The pages whose picture the page asked for, with the picture each showed then and when (T-328). */
    pictures: Map<string, { before?: string; at: number; }>;
    /** The pictures of the master's turns, as the log tells them from `from`, in milliseconds, until `until` once the turn ended (T-243). */
    made: { from: number; until?: number; } | undefined;
    /** The picture each page showed when the chat said it ready: never said twice. */
    picturesSaid: Map<string, string>;
    /** The chats of the characters who speak for themselves (D-681). */
    voices: VoiceChats;
}

// What keeps a chat from opening, or its model from changing, that names nothing.
export const noChat = refusalWords("No chat with the master is open: open one first.", "no-chat");

/** The state of a new table's chat, for the campaign at `options.root`, with the campaign's last chat read. */
export function chatState(options: TableChatOptions): ChatState
{
    const driverOf = options.driver ?? masterDriver;
    const now = options.now ?? Date.now;
    const state: ChatState = {
        options,
        openMaster: options.open ?? openMaster,
        driverOf,
        now,
        newToken: options.newToken ?? (() => randomBytes(16).toString("hex")),
        trace: options.environment[traceVariable]?.trim() || undefined,
        messages: [],
        lastId: 0,
        last: readLastChat(options.home, options.root),
        chat: undefined,
        waiting: undefined,
        found: undefined,
        tokens: new Set<string>(),
        flow: undefined,
        pageCame: false,
        takingUp: undefined,
        mend: false,
        corrected: [],
        cutShort: false,
        sending: undefined,
        turnFrom: undefined,
        owedRolls: new Set<string>(),
        untoldTimes: new Map<string, number>(),
        unstoried: 0,
        fightTurn: { untold: 0, next: false },
        // Never asked while the host's program is being replaced.
        models: modelKeeper({
            ask: (host) => (state.access?.updating(host) === undefined ? askModels(host, { ...options, folder: options.root }, driverOf) : Promise.resolve([])),
            changed: () => options.changed(),
            now,
        }),
        access: undefined,
        pictures: new Map(),
        made: undefined,
        picturesSaid: new Map(),
        voices: { open: new Map(), last: Promise.resolve(), asked: new Map(), count: 0, writing: 0, unsure: new Set() },
    };
    state.access = options.helpers === undefined ? undefined : accessKeeper({
        helpers: options.helpers,
        changed: () => {
            state.found = undefined;
            options.changed();
        },
        // Never while the host's chat is open or opening: it tells by itself when the player is signed out.
        busy: (host) => chatIn(state, host),
        program: (host) => hostProgram(host, options, driverOf),
        playedIn: (host) => hostPlayedIn(options.home, host, options.root),
        // Signed in or out, installed: the host's models are asked again, as a list asked before may have come empty.
        accountChanged: (host) => state.models.forget(host),
        ...(options.log === undefined ? {} : { log: options.log }),
        now,
    });
    return state;
}

/** Whether a chat is open, not ended. */
export function isOpen(state: ChatState): boolean
{
    return state.chat !== undefined && state.chat.state !== "ended";
}

/** Whether a chat in this host is open, or opening: none of its programs is started meanwhile but the chat's own. */
export function chatIn(state: ChatState, host: HostId): boolean
{
    return state.chat !== undefined && state.chat.state !== "ended" && state.chat.host === host;
}

/** Whether what the engine tells reaches the page: never in the master's last turn before a new chat, which the page never shows. */
export function shownTurn(state: ChatState): boolean
{
    return isOpen(state) && state.chat?.renewing !== true;
}
