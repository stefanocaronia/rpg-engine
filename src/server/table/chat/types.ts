// The types of the table's chat: what it offers the table and the page, what it takes from outside, and the chat it keeps open.
import type { CharacterVoices, Helpers } from "../../../core/context.ts";
import type { HostId } from "../../../core/hosts.ts";
import type { RefusalBody } from "../../../core/refusal.ts";
import type { HostAccess } from "../../../helpers/index.ts";
import type { EndCode, HostOffered, MasterChat, masterDriver, openMaster, ToolKind } from "../../../master/index.ts";
import type { HostWish, LineMark, PageChat, PageMaster, PageMessage, TurnSight } from "../../dashboard/index.ts";
import type { ResolvedMarks } from "../marks.ts";

/** The table's chat with the master, one at a time. */
export interface TableChat extends PageMaster
{
    /** The characters who speak for themselves, each in a chat beside the master's (D-681). */
    voices: CharacterVoices;
    /** What the page shows of the chat: the hosts, the last choice, the chat and its messages. */
    shown(): ChatShown;
    /** Opens a chat with a host, taking up the campaign's last one in that host unless `fresh`; a refusal when it cannot: its words, with their code and values. */
    open(choice: ChatChoice): RefusalBody | undefined;
    /** What the page asks of an AI app: its sign-in started or cancelled, its installation, a look again at each one's account; why not, as a refusal. */
    hostWish(wish: HostWish): RefusalBody | undefined;
    /** Sees what another window of the engine does to the AI apps, as an update started or ended, and tells the page: each second while one is open. */
    followWork(): void;
    /** Another model, and effort where given, for the open chat between two turns; why not, as a refusal. */
    changeModel(model: string, effort?: string): RefusalBody | undefined;
    /** A new chat in the same host and model, after the master's last turn writes into the campaign what is open; why not, as a refusal. */
    renew(): RefusalBody | undefined;
    /**
     * The player's words to the master; the message kept for the page is `shown` where given, as the sentence without what was added to it, with the `files`
     * the player attached, by their names in the campaign's inbox. `quiet` words, the page's own sentence as Begin sends, go to the master and are kept nowhere;
     * `note`, the table's line of what they ask, is kept once the turn begins, and the turn may end without a word. `speaker`, the player character who
     * speaks, where more than one plays: the master reads their name in front of the words, the page keeps it with them (T-273).
     */
    say(text: string, shown?: string, files?: string[], quiet?: boolean, note?: Line, speaker?: string): "sent" | "busy" | "closed";
    /** Stops the master's turn. */
    stop(): void;
    /** Whether a picture is awaited, asked from the page or of the master's turn; the campaign changed, the files read anew: one that came, or failed, is said in the chat. */
    awaitsPictures(): boolean;
    campaignChanged(): void;
    /** Closes the chat at the player's word; the campaign's last choice stays for the next, which the next table no longer takes up by itself. */
    close(): void;
    /** Closes the chat as the table ends, or as no page is there: the next table takes it up again. */
    release(): void;
    /** A page listens to the table's events: the first takes up the campaign's last chat, where it can be and the player did not close it. */
    listened(): void;
    /** Whether a chat is open, and whether its turn runs. */
    active(): boolean;
    inTurn(): boolean;
    /** Whether a character writes something for themselves now, as their diary after a scene (D-681): no turn, but the chat is not idle. */
    writing(): boolean;
    /** Whether a chat's hello, by the environment it gave, is the open chat's own server. */
    owns(environment: Record<string, string>): boolean;
    /** Whether a chat's hello carries a token this table's chat gave a host, open or not: its server, never a chat opened by hand. */
    gave(environment: Record<string, string>): boolean;
    /** `told`, the story a call is about to show, counted as the master's words. */
    untold(told?: string): { id: string; check?: string; } | undefined;
    unseen(): boolean;
    storyTold(told?: string): boolean;
    owed(id: string): void;
    /** A fight's turn told in the scene next that ends it (SCN-12): the master's words of that turn, under the line of whose turn it was, once what it returns is called, the turn passed. */
    turnTold(told: string): () => void;
    /** What leads to a question, told in ask (ASK-17): shown as the master's words right before it, what they wrote of it once. */
    askTold(told: string): void;
}

/** The host, model and effort the player chose for a chat, and whether it starts anew. */
export interface ChatChoice
{
    host: HostId;
    model: string;
    effort?: string;
    fresh?: boolean;
}

export interface ChatShown extends PageChat
{
    hosts: (HostOffered & Partial<HostAccess>)[];
    last?: { host: HostId; model: string; effort?: string; window?: number; resumable: boolean; };
    chat?: {
        host: HostId;
        model: string;
        effort?: string;
        runs?: string;
        efforts?: string[];
        cutShort?: true;
        takenUp?: true;
        state: "idle" | "turn" | "ended";
        why?: string;
        code?: EndCode;
        values?: Record<string, string>;
        tool?: string;
        toolKind?: ToolKind;
        action?: string;
        writes?: boolean;
        /** The character who is speaking for themselves now, by the name the player knows them by, where they do (D-681). */
        speaks?: { name?: string; };
        answers?: true;
        changes?: true;
        memory?: { used: number; limit: number; };
        renewing?: true;
    };
    messages: ChatMessage[];
    /** A chat opened by hand sits at the table: the table's own cannot open. */
    elsewhere: boolean;
}

export type ChatMessage = PageMessage;

/** Words of the player's, the master's or the table's. */
export type Words = Extract<ChatMessage, { from: "player" | "master" | "table"; }>;
export type AskedMessage = Extract<ChatMessage, { from: "asked"; }>;

/** What the table's chat takes from outside. */
export interface TableChatOptions
{
    /** The campaign's folder, where the host runs and the chat's flow is kept, and the engine's data folder, where the last choice is kept. */
    root: string;
    home: string;
    /** The table's own environment and platform, and the player's home, where a host's program is looked for. */
    environment: NodeJS.ProcessEnv;
    platform: string;
    userHome: string;
    open?: typeof openMaster;
    driver?: typeof masterDriver;
    /** A host's program installed with npm, which its driver does not look for. */
    npmProgram?: (host: HostId) => { command: string; args: string[]; } | undefined;
    /** Codex and Claude Code on this computer: each host's account, its sign-in and its installation; without them the page reads none. */
    helpers?: Helpers;
    /** Whether a chat opened by hand sits at the table. */
    elsewhere: () => boolean;
    /** Something the page shows of the chat changed, as the models a host offers; a turn ended. */
    changed: () => void;
    idle: () => void;
    /** A chat closed or ended: its server, which says hello with this token, leaves the table. */
    left?: (token: string) => void;
    /** A chat opened, closed or ended: what else the page shows follows, as whether a sentence said on it reaches the master at once. */
    switched?: () => void;
    newToken?: () => string;
    now?: () => number;
    /** In a game that runs in real time, what time it is and how long since `since`, in milliseconds, for the master; none in any other (TIM-9). */
    clock?: (since?: number) => string | undefined;
    /** The picture a page shows now, as its file and when it changed; none without one. */
    picture?: (page: string) => string | undefined;
    /** Why the making of a page's picture failed since `since`, in milliseconds, as the log keeps it; none where it did not. */
    pictureRefused?: (page: string, since: number) => string | undefined;
    /** The pages whose picture the master set since `since`, in milliseconds, each with when, as the log keeps them (T-243). */
    picturesSet?: (since: number) => { page: string; at: number; }[];
    /** A page as the player sees it, for its picture to be said ready so, and lead where the page shows it: its name or what they saw, its type, its stranger's id; none where they do not see it. */
    pictureSeen?: (page: string) => { name: string; type: string; seen?: string; } | undefined;
    /** A turn of the master's ended, done or failed: what the campaign does after each answer, as an adventure's commit while it is written (T-456). */
    answered?: () => void;
    /** What the chat does, a line at a time; `kept` is what the table's log keeps in the line's place, where the line quotes words of the story. */
    log?: (line: string, kept?: string) => void;
    /** The file the table keeps its log in, which the page is given to name where a chat ended by an error. */
    logFile?: string;
    /** What the engine's marks in a master's message stand for once it is complete, from the campaign as it is then (D-586); none where not given. */
    marks?: (text: string) => ResolvedMarks;
    /** The player's view now, from the campaign as it is, kept as a turn of a fight passes (T-408); none where not given. */
    sight?: () => TurnSight | undefined;
    /** The save the game went back to, until a chat begun after it is confirmed, and that confirmation (D-361, T-512); none where not given. */
    wentBackTo?: () => string | undefined;
    newChatBegun?: () => void;
    /** Runs `run` after `ms` and returns what cancels it, for the characters' chats; by default a timer that keeps no process alive. */
    later?: (ms: number, run: () => void) => () => void;
    /** Whether the campaign is an adventure being written, where the co-author writes their proposals before the ask that offers them (T-511). */
    writing?: () => boolean;
}

/** The open chat: the choice, the token its server says hello with, and how its turn stands. */
export interface OpenChat
{
    host: HostId;
    model: string;
    effort?: string;
    /** The host's own name for the model it runs, once it said it; the efforts that model takes, where the host says them only once it is chosen. */
    runs?: string;
    efforts?: string[];
    token: string;
    master: MasterChat;
    state: "idle" | "turn" | "ended";
    why?: string;
    /** Why it ended beside the words, as the player no longer signed in, with the code's values. */
    code?: EndCode;
    values?: Record<string, string>;
    tool?: string;
    /** The tool's kind, and the action a command of the rpg server is called with: what the page says the master does. */
    toolKind?: ToolKind;
    toolAction?: string;
    /** The master's message of this turn, when its first words came, and the block of text it ends with. */
    reply?: Words;
    replyAt?: number;
    block?: number;
    /** Where the words the master wrote in that message since their last call begin: what comes before it is the story (T-511). */
    storyAt?: number;
    /** Whether it takes up a chat of the host's, and whether the host said its session yet. */
    resumed: boolean;
    sessionTold: boolean;
    /** Whether the player said anything in it yet, since it was opened. */
    said: boolean;
    /** Whether the master wrote anything in this turn, and the tool the table refused it in it; whether the table wrote to it once in this turn of the player's. */
    spoke?: boolean;
    /** Whether the turn answers quiet words the page noted in the chat, as a picture asked for: one that ends without a word is no trouble. */
    noted?: boolean;
    refused?: string;
    nudged?: boolean;
    /** Whether the turn that runs is one the host began by itself: the player's turn goes on, its rolls still owed. */
    byHost?: boolean;
    /** Whether another model was asked between turns, until the next turn ends. */
    changed?: true;
    /**
     * That change until the host takes it: the model and effort asked, which the chat and the campaign's last choice take only then, and the table's line
     * for it, never written for a change the host did not take; and the host's name for it and its efforts, where the host said them before it took it.
     */
    pending?: { model: string; effort?: string; line: Line; runs?: string; efforts?: string[]; };
    /** The tokens in the master's context, as the host last said them. */
    used?: number;
    /** The tokens at which the host sums up the chat, as the player's memory asked it (D-646), and the most the model holds, as the host said it. */
    compactAt: number;
    window?: number;
    /** Whether the turn that runs is the last before a new chat, which the page never shows. */
    renewing?: true;
    /** The line of a change taken in that turn, the new chat's: written in this chat's file only where the player stops the turn and the chat stays. */
    renewLine?: Line;
    /** The save the game went back to in the turn that runs: the chat gives way to a new one as it ends (T-512). */
    back?: string;
    /** When it was opened, in milliseconds; where it took the place of another, renewed or gone back to a save, `goesOn`, when the first of them was. */
    since: number;
    goesOn?: true;
}

/** A line of the table in the chat: its words, and beside them what it says for a page that says it in its own language. */
export interface Line
{
    text: string;
    mark: LineMark;
}

/** A host's program on this computer. */
export type Program = { command: string; args: string[]; };
