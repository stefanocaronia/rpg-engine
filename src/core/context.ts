import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { HostId } from "./hosts.ts";
import type { FileStore } from "./store.ts";

/** How long the player may take to click, on the page or in the host's form: as long as a host waits for a call that keeps reporting progress. */
export const playerWait = 30 * 60 * 1000;

/** What a command needs from the outside world: tests replace it to get repeatable results. */
export interface Context
{
    /** Folder the command runs in: commands look for the campaign here and in the folders above. */
    folder: string;
    /** Rolls one digital die: an integer from 1 to `sides`. */
    random(sides: number): number;
    now(): Date;
    /** A new short id for a line of the log. */
    newId(): string;
    /** A new random salt for a hidden roll. */
    newSalt(): string;
    /** Who acts: the master, the player or a companion. For now always the master. */
    actor: string;
    /** The operating system, as Node names it (win32, linux, darwin): some files differ by it. */
    platform: string;
    /** The player, where the surface can ask them directly, as an AI host that shows forms does (D-148); missing elsewhere. */
    player?: Player;
    /** The player through the dashboard's page, when the MCP server serves one (D-279): it comes before the form, while a page is open. */
    page?: Player;
    /** The call's cancel, as the host sends it when the user stops the call (ASK-9); MCP only. */
    signal?: AbortSignal;
    /** The folders that hold the installed game systems, nearest first (SYS-1). */
    systemFolders: string[];
    /**
     * The code of the systems that bring some, by name, loaded as the command line, the MCP server or the dashboard starts (D-448): what it gives, a package's
     * code (D-514), or what kept it from loading, as another's code without the player's yes (D-511) or one made for another API.
     */
    systemCode?: Record<string, ({ code: object; } | { problem: string; } | { refused: string; }) & { version?: string; }>;
    /** The folders that hold the installed extensions, each a package folder or npm's node_modules (D-436); none where missing. */
    extensionFolders?: string[];
    /** Where the packages of data alone are unpacked, for every campaign on this computer: themes/<id>/ and languages/<code>/; none where nothing installs them. */
    unpacked?: string;
    /** The AI app the MCP server serves, by the name it gives itself, such as claude-code; missing on the command line. */
    host?: () => string | undefined;
    /** The packages the player said no to in a window in this session, by the name npm describes: never asked again until the server starts again (D-510). */
    declined?: Set<string>;
    /** The chat the MCP server serves, as the dashboard needs it for the player's sentences (D-495); missing on the command line. */
    chat?: ChatState;
    /** The command was typed by the player in their own terminal: their own hands, as the yes to a package not ours needs (D-441). */
    terminal?: boolean;
    /** npm on this computer, which installs the packages in the engine's own folder (D-436); missing where nothing installs, as in most tests. */
    packages?: PackageManager;
    /** rpg-engine itself on npm, which the player updates from the dashboard, never the master (D-515 (3)); missing outside the game's server, and in tests. */
    engine?: EngineUpdater;
    /** A window of the player's operating system, for a yes the master cannot give (D-478); only where a player sits, never in the tests. */
    confirm?: Confirm;
    /** Downloads a file over https, at most `most` bytes (ADV-1), with the headers given, as a User-Agent and a Range (CIT-10, CIT-13); missing where nothing reaches the web, as in the tests. */
    download?(url: string, most: number, signal?: AbortSignal, headers?: Record<string, string>): Promise<Uint8Array>;
    /** Waits, as between two searches of OpenStreetMap's geocoder (CIT-11); a pause of real time where missing. */
    pause?(milliseconds: number): Promise<void>;
    /** GitHub, where the player connects the campaign's repository from the page (D-598); missing where nothing reaches the web, and a server of their own in tests. */
    github?: GitHubServer;
    /** The player's sign-in to ElevenLabs on this computer, from the page's Settings (D-645); missing where nothing signs in, as in tests. */
    elevenLabs?: ServiceSignIn;
    /** The files as the MCP server keeps them for a whole session (D-137, D-193); without it, each call reads them afresh. */
    files?: FileStore;
    /** The parts of the instructions already given in this chat, which the MCP server keeps until instructions starts over (D-97); without it, every call gives them. */
    told?: Set<string>;
    /** Whether the campaign had the character agent as the MCP server started, in each host that has agents (D-490, D-580): the chat of that host then gets Voices. */
    characterAgents?: Partial<Record<HostId, boolean>>;
    /** The characters of the story, each with a chat of their own beside the master's (D-681): at a campaign's table alone. */
    voices?: CharacterVoices;
    /** The link of the player's dashboard, when the MCP server serves one (D-270); status gives it. */
    dashboard?: string;
    /** Whether another chat of the campaign, still open, serves the dashboard at that link, which this chat takes over once it closes (D-577). */
    dashboardHeld?: boolean;
    /**
     * What the player changed on the dashboard since the master's last call, taken for the head of the next call's answer, and given back when that answer
     * never goes, as for a call the user stopped (D-341); the parts it tells count as told in `told`, the call's own.
     */
    news?: (told?: Set<string>) => { lines: string[]; restore(): void; };
    /** The pages the author wrote by hand on the adventure's document that the co-author has not read since (D-642): write refuses them until show reads them. */
    handWritten?: HandWritten;
    /** What makes pictures from words on this computer (D-308), as Codex with the player's login; missing where none can, as in tests. */
    pictures?: PictureMaker;
    /** Lines for the master's next call, as of a picture that came after its call answered (D-572); MCP only. */
    later?: LaterLines;
    /** What writes text from a brief on this computer, outside the chat, as Codex or Claude Code with the player's login, or OpenCode in its own chat (D-406); missing where none can. */
    writer?: TextWriter;
    /** A game system's pages translated on this computer as a player first reads them, where the system has no translation of its own (D-539); missing elsewhere. */
    texts?: SystemTexts;
    /** What reads the player's documents outside the chat (D-489 (1)): none where no helper is ready, and in tests. */
    reader?: DocumentReader;
    /** The OCR of the player's system, which reads pages of a PDF without readable text from their pictures (LIB-4): by page number, those it read; none where there is none. */
    ocr?: (pdf: string, pages: number[], signal?: AbortSignal, onPage?: (read: Map<number, string>) => void) => Promise<Map<number, string>>;
    /** Starts reading the books of this computer's library in a process of its own, one at a time on a computer (LIB-3); none in tests. */
    readLibrary?: () => void;
    /** The folder of the index of the player's books (LIB-3), in their local data, which no profile syncs; none where there is no library. */
    bookIndex?: string;
    /**
     * Starts the import's runs in a process of their own, apart from the chat, in the campaign's folder: an import outlives a chat closed or an MCP server
     * started again (playtest 18). None on the command line, which runs them itself, and in tests.
     */
    importRunner?: (root: string) => void;
    /** The trials of an adventure being written on this computer (D-638): where their copies are, the models the AI apps offer, a trial played apart; none in tests. */
    trials?: TrialRunner;
    /** The folder of this player's data on this computer, apart from any campaign: the page's words translated on the fly (D-406). */
    home?: string;
    /** The user's own home on this computer, where an AI app keeps its settings for every folder, as Antigravity's (D-578); missing in tests. */
    userHome?: string;
    /** Where Codex keeps its settings on this computer, CODEX_HOME or .codex in the user's home, which trust a campaign's hook (T-256); missing in tests. */
    codexHome?: string;
    /** The folder of the dashboard's built page, whose i18n/ lists every phrase it has (D-423). */
    pageFolder?: string;
    /** Codex and Claude Code on this computer, installed and signed in with the player's yes (D-424); missing outside the MCP server, as in tests. */
    helpers?: Helpers;
    /** The chats the campaign's table kept, as the player read them, the characters' own words too (D-681): what a host's copy of them lacks; missing elsewhere. */
    tableChats?: (root: string) => TableChatKept[];
    /** Where the AI hosts keep their chats on this computer, which the MCP server copies into the campaign (T-225); missing elsewhere, as in tests. */
    chatFolders?: ChatFolders;
    /**
     * At a campaign's table (D-582): says that the packages' code it loaded is no longer the code on disk, so that the table ends once no call runs. Missing
     * for a chat's own server, which a new chat starts again.
     */
    codeOutdated?: () => void;
}

/**
 * Forgets what of a server's context was its chat's, as that chat leaves a campaign's table (D-582): what it was told, the lines left for its next call, its
 * form player, the chat itself (its calls, Codex's thread, the dashboard offered, its session), whether its host had the character agent, and where its host
 * keeps its chats. A new chat's server makes them again.
 */
export function forgetChat(context: Context): void
{
    context.told = undefined;
    context.later = undefined;
    context.player = undefined;
    context.chat = { calls: 0 };
    context.characterAgents = undefined;
    context.chatFolders = undefined;
}

/**
 * The characters of the story, each in a chat of their own that the table opens in the master's app (D-681): a character knows only what their page and the
 * scene gave them, hears what is said while they are there, and answers in words the page shows as they come.
 */
export interface CharacterVoices
{
    /** Whether a character can answer: the table's own chat with the master is open. */
    ready(): boolean;
    /** A character's answer to the moment they are in, one character at a time, in the order asked; or why they could not give it, never thrown. */
    answer(asked: VoiceAsked, signal?: AbortSignal): Promise<VoiceAnswer>;
    /** Who spoke for themselves in the story since a moment, in milliseconds, by their pages' names, and when they last did. */
    spoke(since: number): { name: string; at: number; }[];
    /** What a character writes of a moment for themselves, asked where the story does not show it, as their diary; none where they could not. */
    writes(asked: Omit<VoiceAsked, "told">, signal?: AbortSignal): Promise<string | undefined>;
}

/** The moment a character answers: who they are, what they heard, and what the master adds. */
export interface VoiceAsked
{
    /** The character's page, and the name the player knows them by, where they do. */
    name: string;
    shown?: string;
    /** The page's other names, one it had before among them, which older messages keep. */
    aliases?: string[];
    /** Who they are and how they answer, for a chat that opens; what they know now, a line of which that is new a chat already open is told. */
    role: string;
    knows: string;
    /** When they were there to hear the story, in milliseconds of real time, and whether it `began` as the scene did, `after` one without them ended, or as they came into it; empty for who was not. */
    there: { from: number; to?: number; began?: "scene" | "entry"; after?: number; }[];
    /** How they call who said the player's words: the character who speaks, where more than one plays. */
    caller: (speaker?: string) => string;
    /** The story that leads to the moment, which the page shows first; what they see and hear that it has not told. */
    told?: string;
    moment?: string;
    /** What was said of late that they did not hear or see, in its own words. */
    unheard?: string[];
}

/**
 * What a character answered: their words and gestures, which the page `shown` shows already, and what they keep to themselves; or that the words were not for
 * them but for who is out of the story, `aside`; why they could not. Or, where nothing was asked, the passages given as not heard that no one said; or those
 * `by` another did not hear, which these would, or the player's words `before` they came in, or an exchange
 * in `earnest`, out of the story, of which the master said nothing: each asked once, as one is easily forgotten.
 */
export type VoiceAnswer =
    | { passage: string; keeps?: string; shown: boolean; }
    | { aside: true; }
    | { failed: string; }
    | { notSaid: string[]; }
    | { unsure: { passage: string; by: string; }[]; }
    | { before: string; }
    | { earnest: string[]; };

/** A chat of the campaign's table as it is read back: its name, its messages, each with when it was written, and the ids its hosts keep their copies of it under. */
export interface TableChatKept
{
    host: string;
    id: string;
    messages: { who: "player" | "master"; at: string; text: string; }[];
    sessions: string[];
}

/** A model an AI app of this computer offers, as its own list says it: its id, its name, its efforts lowest first, the app's own default, paid by the answer. */
export interface OfferedModel
{
    id: string;
    name: string;
    efforts: string[];
    advised?: true;
    metered?: true;
}

/** Whether an AI app is signed in on this computer: in, out, or unknown where its status said nothing or the engine does not ask it. */
export type AppAccount = "in" | "out" | "unknown";

/** The trials of an adventure on this computer (D-638): their folder, beside the engine's other local data; what each AI app offers; a trial started apart. */
export interface TrialRunner
{
    /** Where the copies are played and the mark of the one trial is kept, out of any campaign and any profile that syncs. */
    folder: string;
    /** The models each AI app of this computer offers, asked of the app, with its account; an app not here, signed out or not answering has none. */
    models(): Promise<{ host: HostId; models: OfferedModel[]; account: AppAccount; }[]>;
    /** Whether a host's app is signed in on this computer, as its own status says; unknown where it does not say, or the engine does not ask it. */
    account(host: HostId): Promise<AppAccount>;
    /** Whether a host's program can play the party with that model on this computer now. */
    playerReady(host: HostId, model: string): boolean;
    /** Starts the trial of the folder given in a process of its own, outliving the chat: its process's id, or why it could not start. */
    start(trial: string): { pid: number; } | { failed: string; };
}

/** GitHub as the engine reaches it (D-598): its site, where the player signs in and git pushes, its API, and the client id of the engine's OAuth app there. */
export interface GitHubServer
{
    site: string;
    api: string;
    app: string;
}

/** Where the AI hosts keep their chats on this computer, each in its own way (T-225, T-482). */
export interface ChatFolders
{
    claudeCode: string;
    codex: string;
    /** Antigravity's folders of data, agy's and the app's, each with its list of chats and their steps. */
    antigravity: string[];
    /** OpenCode's database, which holds all its chats. */
    openCode: string;
}

/** Lines for the master at the head of their next call: added as they come, taken by the call, given back by one whose answer never goes. */
export interface LaterLines
{
    add(line: string): void;
    take(): string[];
    giveBack(lines: string[]): void;
}

/** A game system's pages a player reads, translated into the campaign's language in the background where they lack it (D-539). */
export interface SystemTexts
{
    /** Asks for these pages of a system in a language, with the system's words there as a glossary; those translated or on their way are left. */
    want(language: string, system: { name: string; title: string; }, pages: { path: string; name: string; body: string; }[], glossary: Record<string, string>): void;
    /** Whether pages are being translated into a language now. */
    translating(language: string): boolean;
}

/** A package for rpg-engine as npm or its folder describes it (D-439): its name, version and kind, and what it is. */
export interface PackageInfo
{
    name: string;
    version: string;
    /** What its package.json says it is for rpg-engine: extension, system…; undefined for a package that is not one. */
    kind?: string;
    /** The version of the extensions' API it is made for (D-441). */
    api?: number;
    /** The game system an extension is made for, as its package.json says beside its kind, so that a catalog tells it before it is installed (D-548). */
    system?: string;
    description?: string;
    /** Who wrote it, as npm gives it. */
    author?: string;
    /** Whether it brings code that runs, by its package.json: a main, exports or a command. */
    code?: boolean;
    /** Whether it needs other packages, which npm installs beside it. */
    dependencies?: boolean;
    /** Its latest version, when that one needs a newer rpg-engine than this one and this is the newest this one reads (D-515 (2)): with the first engine that reads it. */
    newer?: { version: string; engine?: string; };
}

/** What the window of the player's operating system said: yes, no, or none when it could not be shown. */
export type Confirmed = "yes" | "no" | "none";

/** A yes or no asked of the player in a window of their operating system, which the master cannot answer with its own tools (D-478); its buttons, Install by default. */
export interface Confirm
{
    ask(title: string, text: string, signal?: AbortSignal, answers?: { yes: string; no: string; }): Promise<Confirmed>;
}

/** npm for the packages (D-436): what one is before it is installed, installing it in the engine's folder without running its scripts, and the search. */
export interface PackageManager
{
    /** A package by its npm name, with a version or not, or by its folder; why not when there is none. */
    describe(spec: string): Promise<PackageInfo | { failed: string; missing?: true; }>;
    /** Installs it: undefined once it is installed, else why not. */
    install(spec: string): Promise<string | undefined>;
    /** Takes an installed package off this computer, by its name: undefined once it is gone, else why not. */
    uninstall(name: string): Promise<string | undefined>;
    /** The packages for rpg-engine npm has, by their keyword and what their package.json says. */
    search(): Promise<PackageInfo[] | { failed: string; }>;
    /**
     * The newest version of a package npm's registry has that this engine reads (D-569), asked within a few seconds; undefined when the registry does not
     * answer in time, or has none. Missing where npm is not asked, as in most tests.
     */
    newest?(name: string): Promise<string | undefined>;
    /**
     * The texts of the files wanted of a package on npm, by their paths, at the version given, read without installing it or keeping it (D-682): within some
     * seconds and some megabytes, its bytes checked as npm checks them; why not where they cannot be read. Missing where npm is not asked.
     */
    texts?(name: string, version: string, wanted: (path: string) => boolean): Promise<{ texts: Record<string, string>; } | { failed: string; }>;
}

/** How this rpg-engine is installed (D-515 (3)): globally by npm, which updates it; as npm link of a folder in development; or any other way, from that folder. */
export type EngineInstall = { how: "global"; } | { how: "link"; folder: string; } | { how: "other"; folder: string; };

/** rpg-engine itself on npm (D-515 (3)): its latest version, how this one is installed, and its update to a version, as it was installed. */
export interface EngineUpdater
{
    /** The latest version npm has; why not when npm cannot be asked. */
    latest(): Promise<{ version: string; } | { failed: string; }>;
    installed(): Promise<EngineInstall>;
    /** The version in its folder now, which a chat started after an update runs, the running one being read as the server starts. */
    onDisk(): string;
    /** Installs that version globally with npm: undefined once it is installed, else why not. */
    update(version: string): Promise<string | undefined>;
}

/** A program of this computer that writes and draws outside the chat, with the player's own login (D-424). */
export type HelperName = "codex" | "claude";

/** A program the engine installs in its own folder for an AI host: the helpers, and OpenCode (D-587). */
export type AppName = HelperName | "opencode";

/** How a helper program stands: not on this computer, there without the player's login, signed in with an API key, which the engine never uses, or ready. */
export type HelperState = "missing" | "logged out" | "api key" | "ready";

/**
 * Why a helper program's sign-in or installation failed or did not start: the words, and where whoever tells it knows them, their code and its values, for a
 * page to say them in its own language; what the program or npm said travels as it is, in a value.
 */
export interface HelperFailure
{
    why: string;
    code?: string;
    values?: Record<string, string>;
}

/** An AI host's program as it starts, with no shell: the command, and the arguments before the host's own. */
export interface AppProgram
{
    command: string;
    args: string[];
}

/** The version of an AI host's program, and where a newer one is there, that one and who brings it. */
export interface AppVersion
{
    version: string;
    newer?: string;
    /** The engine, at the player's click; the desktop app the program came with, by itself; or the player, by hand, with `command` where it is known. */
    by?: "engine" | "app" | "hand";
    command?: string;
}

/** The player's sign-in of a helper program: waiting for them in the browser, with the link it gave; done; or failed, and why. */
export type HelperLogin = { state: "waiting"; link?: string; } | { state: "done"; } | ({ state: "failed"; } & HelperFailure);

/**
 * The chat of an MCP server, kept across its calls: the master's calls running now, the Codex thread of the last one, and what the dashboard does as each
 * begins and ends (D-495); whether status has already had the master offer the dashboard, as its first does (D-353).
 */
export interface ChatState
{
    calls: number;
    thread?: string;
    /**
     * Whether the fence of Codex's character agent was looked at under the folder Codex keeps of this chat's thread, which its calls name, how many calls
     * looked for that folder, and whether Codex skips the fence there (T-256): the agent's role then stays away while the chat's process lives.
     */
    fenceLooked?: boolean;
    fenceTries?: number;
    unfenced?: boolean;
    /** The host's own id of the chat, as Claude Code gives it to its servers, for the doorbell's hook to find its server (D-495). */
    session?: string;
    beforeCall?: () => void;
    afterCall?: () => void;
    /** The chat is the table's own, inside the dashboard's page: the player needs no link to it. */
    atTable?: boolean;
}

/** Codex and Claude Code on this computer (D-424, D-425): how each stands, installing one in the engine's own folder, and the player's sign-in. */
export interface Helpers
{
    /** How a program stands; where its status says nothing, as last known, else signed out. */
    state(name: HelperName): HelperState;
    /**
     * How a program stands, asked without holding the process: for a server that must answer meanwhile. It fails where the program does not say, too slow,
     * failed or not read: not knowing is never signed out.
     */
    look(name: HelperName): Promise<HelperState>;
    /** Installs a program in the engine's folder, one installation on this computer at a time: undefined once it answers there, else why not. */
    install(name: AppName): Promise<string | undefined>;
    /** As install, why not with its code and values: what a page asks, to say it in its own language. Without it, install's words stand alone. */
    tryInstall?(name: AppName): Promise<HelperFailure | undefined>;
    /**
     * Starts the sign-in once, kept alive for ten minutes, and tells how it stands once it gave its link or ended, or after a few seconds; `ended` hears how it
     * ends, done or failed, and a failure it heard is not told again. Failed at once where another process of the engine has one of that program under way.
     */
    login(name: HelperName, ended?: (login: HelperLogin) => void): Promise<HelperLogin>;
    /** Stops the sign-in under way, its program and all it started; nothing where none is. */
    cancel(name: HelperName): void;
    /** The version of a host's program, and the newer one there is, asked of who publishes it once a day; undefined where the program does not say its own. */
    appVersion?(host: HostId, program: AppProgram): Promise<AppVersion | undefined>;
    /** Updates a host's program where it is, by the way it was installed, one on this computer at a time: undefined once it says a newer version, else why not. */
    updateApp?(host: HostId, program: AppProgram): Promise<HelperFailure | undefined>;
    /** Whether this window of the engine, or another, is updating a host's program: it is not started meanwhile. */
    updatingApp?(host: HostId): boolean;
    /** Whether any app is being installed or updated on this computer, in this window of the engine or another: one at a time. */
    workingOnApps?(): boolean;
    /** Why the last update of a host's program failed, whichever window of the engine ran it, once it ended: undefined where it was done. */
    updateFailed?(host: HostId): HelperFailure | undefined;
}

/** What writes text from a brief outside the chat (D-406): whether it can now, and its answer, none when it gave none. */
export interface TextWriter
{
    ready(): boolean;
    write(brief: string): Promise<string | undefined>;
}

/** What reads the player's documents outside the chat and writes an adventure from them (D-489 (1)): whether it can now, and one run of a brief in a folder. */
export interface DocumentReader
{
    ready(): boolean;
    /** The program that would read now, which the player is told the document goes to (D-493). */
    program?(): "Claude Code" | "Codex" | "OpenCode" | "Antigravity" | undefined;
    /** The model it reads with, where the player chose it in the program, as in OpenCode, which may be paid by the call. */
    model?(): string | undefined;
    /** Takes away what a run stopped from outside left, as the importer's own process killed by a cancel. */
    clean?(): void;
    /** One run: the brief on its input, reading only in `folder` and writing only in its `writable` subfolders; its last words, or why it stopped. Stopped by `signal`. */
    read(folder: string, brief: string, writable: string[], signal?: AbortSignal): Promise<{ said: string; } | { failed: string; }>;
}

/**
 * Whether pictures can be made here, or why not, in words the master can tell the player, and in the player's own with the steps to have them, one a line,
 * numbered, with the commands between backticks (D-341). Ready, who makes them, as Codex, Claude, Antigravity or ElevenLabs, and the master's own image tool
 * it names, or that the player is to name it, or that the chat draws them itself as SVG code (D-572).
 */
export type PicturesReady =
    | { ready: true; maker?: string; tool?: string; askTool?: true; draws?: true; }
    | { ready: false; why: string; fix?: string; };

/**
 * What a picture shows (D-308, D-388, D-408): a place as the party sees it arriving, a quest as the character knows it, the portrait of one of the party as
 * the player sees them, a creature's head, or an item as it is seen (D-634 (4)); never what the table keeps out.
 */
export interface PictureSubject
{
    kind: "place" | "quest" | "portrait" | "creature" | "item" | "deck";
    name: string;
    /** For a portrait or a creature, what the game says they are, as far as the character knows: what their page derives from, and for the party the line under their name. */
    who?: string;
    seen: string;
    unseen: string[];
}

/** A picture made: its file, and what to call once it is copied, which clears the maker's own copy. */
export interface MadePicture
{
    file: string;
    done(): void;
}

/**
 * A service the engine calls itself with the player's sign-in (D-645): how the sign-in stands, made until `signal` stops it, with `open` told its link, or
 * forgotten; `browse` opens a link in the player's default browser, whether one was started.
 */
export interface ServiceSignIn
{
    state(): "in" | "out" | "expired";
    signIn(open: (address: string) => Promise<void>, signal: AbortSignal): Promise<void>;
    signOut(): void;
    browse(address: string): Promise<boolean>;
}

/** What makes a picture from a brief: whether it can, and the picture, or why none came. */
export interface PictureMaker
{
    /** Asked once; with again, a no a minute old or more is asked once more, as after the player logs in. */
    ready(again?: boolean): PicturesReady;
    /** A picture, or why none came; onlyThis when the next may come, as after a safety check or a timeout (D-572). */
    make(subject: PictureSubject): Promise<MadePicture | { refused: string; onlyThis?: true; }>;
    /** Where the chat makes the picture itself with its own tool (D-390), as Antigravity: the brief it follows; the engine then starts nothing. */
    brief?(subject: PictureSubject): string | undefined;
    /** The other makers the engine can start for a picture the chosen one did not make, by id and name, for the player to pick. */
    alternatives?(): { id: string; name: string; }[];
    /** A picture by one of the alternatives, or by the chosen one again with "again", for this picture alone. */
    makeWith?(id: string, subject: PictureSubject): Promise<MadePicture | { refused: string; onlyThis?: true; }>;
}

/** The player's own words in place of a button, as the dashboard's page lets them write (ASK-10). */
export interface Said
{
    said: string;
}

/** Whose sheet a roll's checks read, and by button the field each one rolls, for the page to light that row of the sheet (ASK-12). */
export interface Rows
{
    who: string;
    fields: (string | null)[];
    /** By button, its name and the note under it when a package words it, as Reroll and 3 left (D-507). */
    buttons?: ({ name: string; note?: string; } | null)[];
    /** The rule under the buttons, in a line. */
    rule?: string;
    card?: CardAsked;
    /** The roll is forced (D-507): no button turns it down, and no words of the player's take its place. */
    forced?: true;
    /** The roll is a toss of coins (ASK-15): its button shows them, and the tray's coins answer it. */
    toss?: true;
    /** What the roll must reach (ASK-16): behind the screen only that there is one, unless the number is a field of who rolls (D-287). */
    target?: AskedTarget;
    /** The points the player may spend on the roll before the dice (ASK-18). */
    points?: Points;
}

/** The points of a counter a player spends on a roll before the dice, 1 more each (ASK-18): what the page shows now, none once it has none left; and how many it gives. */
export interface Points
{
    shown(): PointsAsked | undefined;
    give(count: number): void;
}

/** The counter as it is, nothing spent yet; how many of its points the player gives; and by button, whether they add to it. */
export interface PointsAsked
{
    field: string;
    value: number;
    max?: number;
    given: number;
    adds: boolean[];
}

/** A target as the page may see it before the roll (ASK-16): screened, or its comparison, number, natural faces and the field it was read from. */
export type AskedTarget = { screened: true; } | { operator: ">=" | ">" | "<" | "<="; value: number; faces: { face: number; succeeds: boolean; }[]; field?: string; };

/**
 * The card of a package's widget a question is asked in (D-507): the widget, by its package's name and its own, as lockpicking.lock, and which attempt it is;
 * what it shows, read when it is asked for, never in the way of the question.
 */
export interface CardAsked
{
    widget: string;
    key: string;
    shows(): Promise<unknown>;
}

/** A square of a place's map the player touched, by its name, such as E4 (ASK-11). */
export interface Picked
{
    square: string;
}

/** The cards the player touched, by their place among those they were given to pick from (ASK-19). */
export interface PickedCards
{
    cards: number[];
}

/** A card as the player may see it: its title, its value and the address of its picture once they have seen its face, and how it lies. */
export interface SeenCard
{
    title?: string;
    value?: number;
    picture?: string;
    reversed?: true;
    slot?: string;
    up?: true;
}

/**
 * The cards the player picks from (ASK-19): their deck, by its mark and by its name, its kind's when the player does not know its page; where they are, a place,
 * "hand" for the player's own, "other hand" or "pile", and which of the hands the player sees; whether they go to the table; how many they pick; and each as the player
 * may see it, on the table with its place among those of its slot.
 */
export interface CardsAsked
{
    id: string;
    deck: string;
    back?: string;
    from: string;
    hand?: number;
    toTable?: true;
    least: number;
    most: number;
    cards: (SeenCard & { at?: number; })[];
}

/**
 * The dice a rest lets the player's character spend (ASK-14): each counter of dice with what a die adds, the counter they give to as it was at the question
 * and as it is, and the dice rolled so far, each by the id of its line in the log.
 */
export interface SpendAsked
{
    who: string;
    dice: { field: string; sides: number; value: number; max: number; adds: number; }[];
    gives: { field: string; from: number; value: number; max?: number; };
    rolls: { id: string; field: string; face: number; adds: number; total: number; }[];
    /** A package's rule under the dice (D-514). */
    rule?: string;
}

/**
 * The dice of a rest as a page asks them (ASK-14): what it shows now, a die of a counter spent, or why not, and what the master hears of the dice spent when
 * the call that asks them is stopped; none when none was.
 */
export interface Spending
{
    shown(): SpendAsked;
    spend(field: string): string | undefined;
    spent(): string | undefined;
}

/** The pages written by hand that the co-author has not read since: `unread` asks of one, `read` marks it read. */
export interface HandWritten
{
    unread(name: string): boolean;
    read(name: string): void;
}

export interface Player
{
    /**
     * Asks the player one question with buttons: the index of the label they chose; undefined when no one answered; "unavailable" when the surface turned out
     * unable to show the buttons, so that from then on the master asks in words; "absent" when no one is there to see them now, as a dashboard with no page open.
     */
    choose(question: string, title: string, labels: string[], signal?: AbortSignal, rows?: Rows): Promise<number | Said | undefined | "unavailable" | "absent">;
    /** Asks where a player character, who, moves on the map of its place (ASK-11): the square, the change of mind as its one button (0), or the player's words; only a page can. */
    chooseSquare?(question: string, title: string, change: string, who: string, signal?: AbortSignal): Promise<Picked | 0 | Said | undefined | "absent">;
    /** Asks a player character, who, for cards of a deck (ASK-19): those picked, the change of mind as its one button (0), or the player's words; only a page can. */
    chooseCards?(question: string, title: string, change: string, who: string, pick: CardsAsked, signal?: AbortSignal): Promise<PickedCards | 0 | Said | undefined | "absent">;
    /** Asks the player to spend the dice of a rest one at a time (ASK-14), until the button that ends it (0), maybe in a package's card (D-514); only a page can. */
    spendDice?(question: string, title: string, done: string, spending: Spending, signal?: AbortSignal, card?: CardAsked): Promise<0 | undefined | "absent">;
    /** Whether a question waits for the player there now, as on the dashboard's page; a form does not say. */
    asking?(): boolean;
    /** As the call whose questions were asked in a card ends: the card as it is after the last dice (D-507). */
    cardEnded?(card: CardAsked): void;
    /**
     * The roll of the player's the master has not told in its words yet, `told` counted as told, the story the call is about to show, where the surface knows,
     * as the table's chat does; the same roll a few times at most.
     */
    untold?(told?: string): { id: string; check?: string; } | undefined;
    /** Whether the turn that runs is one the player never sees, where the surface knows, as the master's last before a new chat at the table. */
    unseen?(): boolean;
    /** Whether the master's words, and `told` the call is about to show, tell some story since the player's, where the surface knows; false a few times at most. */
    storyTold?(told?: string): boolean;
    /** A command handed the master the mark of the player's roll `id`, [roll id]: the surface may then ask the master to tell it. */
    owed?(id: string): void;
    /**
     * A fight's turn told in the scene next that ends it, where the surface shows it, as the table's chat does (SCN-12): the page shows each in its time. It is
     * called before the turn passes, whose campaign it reads; what it returns, once the pass is written, shows the words (T-658).
     */
    turnTold?(told: string): () => void;
    /** What leads to a question, told in ask, where the surface shows it, as the table's chat does (ASK-17): right before the question. */
    askTold?(told: string): void;
    /** The game went back to `save`: whether the surface opens the new chat itself, as the table's chat does (T-512); the master then asks the player nothing. */
    wentBack?(save: string): boolean;
    /** When the session began that this chat goes on with, in milliseconds, where the surface opened it in the place of another, as the table's chat does; else none. */
    goesOnSince?(): number | undefined;
}

export function defaultContext(folder = process.cwd()): Context
{
    return {
        folder,
        random: (sides) => randomInt(1, sides + 1),
        now: () => new Date(),
        newId: () => randomUUID().replaceAll("-", "").slice(0, 8),
        newSalt: () => randomBytes(16).toString("hex"),
        actor: "master",
        platform: process.platform,
        // From src/core/ and from dist/core/ alike, the package's systems/ folder is two levels up; then those npm installed (D-485).
        systemFolders: [engineSystemsFolder, join(packagesFolder(), "node_modules")],
        extensionFolders: [join(packagesFolder(), "node_modules")],
        unpacked: join(packagesFolder(), "unpacked"),
        home: userDataFolder(),
        userHome: homedir(),
        codexHome: process.env.CODEX_HOME || join(homedir(), ".codex"),
        bookIndex: join(dirname(packagesFolder()), "library"),
        // The built page is in dist/dashboard, two levels up from src/core/ and from dist/core/ alike.
        pageFolder: fileURLToPath(new URL("../../dist/dashboard/", import.meta.url)),
    };
}

/** The folder of the engine's own package, from src/core/ and from dist/core/ alike two levels up. */
export const engineFolder = fileURLToPath(new URL("../../", import.meta.url));

/** The folder of the game systems the engine ships: those it brings without npm (D-171). */
export const engineSystemsFolder = join(engineFolder, "systems");

/** Where the engine installs the packages, with npm, on this computer (D-436): the player's local data, beside the programs it installs (D-425). */
export function packagesFolder(): string
{
    const home = homedir();

    if (process.platform === "win32") {
        return join(process.env.LOCALAPPDATA || join(home, "AppData", "Local"), "rpg-engine", "packages");
    }

    return process.platform === "darwin"
        ? join(home, "Library", "Application Support", "rpg-engine", "packages")
        : join(process.env.XDG_DATA_HOME || join(home, ".local", "share"), "rpg-engine", "packages");
}

/** Where this player's data is kept on this computer (D-406): the folder the system gives a program's data. */
export function userDataFolder(): string
{
    const home = homedir();

    if (process.platform === "win32") {
        return join(process.env.APPDATA || join(home, "AppData", "Roaming"), "rpg-engine");
    }

    return process.platform === "darwin" ? join(home, "Library", "Application Support", "rpg-engine") : join(process.env.XDG_DATA_HOME || join(home, ".local", "share"), "rpg-engine");
}
