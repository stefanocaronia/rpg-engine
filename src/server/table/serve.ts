// `rpg table` (D-582): a process for a campaign that serves its page with no chat open, and runs the commands of the chat at it, which its `rpg mcp` pipes
// in through a local socket; it ends by itself once no chat and no page has been there for a while, or once the packages' code it loaded changed on disk,
// and when `rpg table --stop` asks it to.
import { createServer, type Server, type Socket } from "node:net";
import { homedir } from "node:os";
import { campaignKind, codexPlaces, findCampaign, refreshHostFiles, refreshUserHostFiles } from "../../campaign/index.ts";
import { chatFolders as hostChatFolders } from "../../chats/index.ts";
import { copyChatsFrom } from "../../commands/shared/campaign/chats.ts";
import { commitCampaign } from "../../commands/shared/campaign/git.ts";
import { newChatBegun, wentBackTo } from "../../commands/shared/campaign/saves.ts";
import { realTimeNote } from "../../commands/shared/time/time.ts";
import { type ChatFolders, type Context, forgetChat, userDataFolder } from "../../core/context.ts";
import { childrenEnded, guardProcess } from "../../core/process.ts";
import type { SessionStore } from "../../core/session-store.ts";
import { withFiles } from "../../core/store.ts";
import { getVersion } from "../../core/version.ts";
import { lookUntil } from "../../core/wait.ts";
import { hostCommand, programsAtWork } from "../../helpers/index.ts";
import { hostInstructions } from "../../instructions/index.ts";
import { copyAfterTurn } from "../chats.ts";
import { type ChatSide, servedContext } from "../context.ts";
import { campaignPageElsewhere, campaignPorts, type Dashboard, type DashboardOptions, type LauncherWay, showPage, startDashboard } from "../dashboard/index.ts";
import { type TableChat, tableChat, type TableChatOptions } from "./chat/index.ts";
import { type Door, welcome } from "./door.ts";
import { probeTable } from "./hello.ts";
import { tableLog, tableLogFile } from "./log.ts";
import { storyMarks, turnSight } from "./marks.ts";
import { pagePicture, pictureRefusal, pictureSeen, picturesSet } from "./pictures.ts";
import { knock, makeTablesFolder, newToken, readPlace, removePlace, removeRefusal, removeSocketFile, type TablePlace, type TableRefusal, tableSocket, writePlace, writeRefusal } from "./place.ts";
import { type Seat, tableSeat } from "./seat.ts";
import { programsWait, turnStopWait } from "./stop.ts";

/** A table at work: its page's link, its place, its end, and what ends it. */
export interface Table
{
    url: string;
    place: TablePlace;
    /** Done once the table ended, its page closed and its place gone. */
    ended: Promise<void>;
    end(why: string): Promise<void>;
    /** Closes the table's own chat with the master at once, its host's process with it, as before the process exits. */
    closeChat(): void;
}

export interface TableOptions
{
    /** The folder the table starts in: a campaign's, or one below it. */
    folder: string;
    /** The engine's data folder on this computer, where the table's place is written. */
    home: string;
    platform: string;
    /** The engine's version, which a chat's must be. */
    version: string;
    /** How long the table waits with no chat and no page before it ends, and how often it looks, in ms. */
    idle?: number;
    idleEvery?: number;
    /** How long it waits once its last page went, never longer than `idle`, in ms. */
    gone?: number;
    /** How long a knock may take to say hello, in ms. */
    helloWait?: number;
    now?: () => number;
    /** The context and the files' session of the table, as a chat's server makes them; the tests give their own. */
    served?: (chat: ChatSide) => Promise<{ context: Context; session: SessionStore; }>;
    dashboard?: DashboardOptions;
    /** Where the chat's host keeps its chats, by its environment; none in the tests. */
    chatFolders?: (environment: Record<string, string>) => ChatFolders | undefined;
    /** What the table does, a line at a time; `kept` is what its log's file keeps in the line's place, where the line quotes words of the story. */
    log?: (line: string, kept?: string) => void;
    /** The file `rpg table` keeps its log in, which the page names where a chat ended by an error; none where it keeps none, as in the tests. */
    logFile?: string;
    /** The way back from the page to the launcher, which `rpg table` is given by the command line; none in the tests, unless they give their own. */
    launcher?: LauncherWay;
    /**
     * What the table's chat with the master takes from outside, the tests' own: the hosts' programs and how they open, the environment, the player's home,
     * the programs whose accounts it reads.
     */
    master?: Partial<Pick<TableChatOptions, "open" | "driver" | "npmProgram" | "environment" | "userHome" | "newToken" | "helpers">>;
}

/**
 * What `rpg table` may be given besides its folder: the table's options, how the process exits on an error nothing caught, and how long the programs it
 * started have to end by themselves before it exits, in ms; the tests give their own.
 */
export type RunOptions = Partial<Omit<TableOptions, "folder">> & { exit?: (code: number) => void; programsWait?: number; };

/** A table opened, the link of one there already, or why it could not start: in a terminal's words, with their code and values for the launcher's page. */
export type Opened = Table | { running: string; } | TableRefusal;

/** What a table is made of once its page serves: its context and files, its page, its seat, and its own chat with the master. */
interface Parts
{
    root: string;
    context: Context;
    session: SessionStore;
    dashboard: Dashboard;
    seat: Seat;
    chat: TableChat;
}

// A table ends as its last window closes, the few seconds a page takes to load again aside; one whose page never came, half a minute after it started.
const idle = 30_000;
const gone = 3000;
const idleEvery = 1000;
const helloWait = 2000;
// How long a table already there may take to answer a knock, and a probe.
const knockWait = 1000;
// How long a table that could not start looks for one that started beside it, and how often.
const lookAgainFor = 1000;
const lookAgainEvery = 100;

/**
 * `rpg table` in the process's folder: the table's link on stdout once it serves, or the link of the one already there; what happens on stderr, and in the
 * file of its log beside its place. Its exit code: 0 once it ended, as after a while with no chat and no page, or on Ctrl+C; 1 when it could not start, or
 * on an error nothing caught. Either end waits for the programs it started to end by themselves, `programsWait` at most, and logs how they did.
 */
export async function runTable(folder = process.cwd(), given: RunOptions = {}): Promise<number>
{
    const home = given.home ?? userDataFolder();
    const root = findCampaign(folder);
    // What the table does is said on stderr and kept in its log's file: one started with no terminal, as from the launcher, has no stderr to read.
    const aloud = given.log ?? ((line: string): boolean => process.stderr.write(`${line}\n`));
    const keep = root === undefined ? undefined : tableLog(home, root, given.now);

    const log = (line: string, kept = line): void => {
        aloud(line);
        keep?.(kept);
    };

    // What the chat takes from outside, the programs whose accounts the page reads included, is the caller's to give: `rpg table` gives this computer's.
    const master = given.master ?? {};
    const logFile = root === undefined ? {} : { logFile: tableLogFile(home, root) };
    const options: TableOptions = { folder, home, platform: process.platform, version: getVersion(), ...given, log, ...logFile, master };
    const opened = await openTable(options);

    if ("refused" in opened) {
        options.log?.(opened.refused);

        // And for the launcher, which started it apart and reads none of its words.
        if (root !== undefined) {
            writeRefusal(options.home, root, opened);
        }

        return 1;
    }

    if ("running" in opened) {
        process.stdout.write(`${opened.running}\n`);
        return 0;
    }

    process.stdout.write(`${opened.url}\n`);
    const stop = (): void => void opened.end("stopped");

    const cleanup = (): void => {
        opened.closeChat();
        removePlace(options.home, opened.place.root, opened.place.token);
    };

    const said = (line: string): void => options.log?.(line);
    const wait = given.programsWait ?? programsWait;
    const unguard = guardProcess("rpg table", "the table", said, cleanup, given.exit ?? ((code) => process.exit(code)), wait);
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    await opened.ended;
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    // The AI apps the table let go end by themselves first, as one saving the player's sign-in: on Windows this process's exit would stop them at once.
    await childrenEnded("the table", wait, said);
    unguard();
    return 0;
}

/**
 * Opens the table of the campaign of `options.folder`: its page served at once, its socket listening and its place written. `running` with the link of a
 * table of the campaign already there; `refused` with why, and what to do, where it cannot start.
 */
export async function openTable(options: TableOptions): Promise<Opened>
{
    const root = findCampaign(options.folder);

    if (root === undefined) {
        // Said in a terminal alone: the launcher never starts a table where there is no campaign.
        return { refused: `rpg table: ${options.folder} is no campaign. Run it in a campaign's folder, or make one there first with rpg init.` };
    }

    const there = await tableThere(options, root);

    if (there !== undefined) {
        return there;
    }

    const parts = await openParts(options, root);
    return "seat" in parts ? await atWork(options, parts) : parts;
}

/**
 * A table of the campaign there already: its link where it answers a probe; a refusal that says what to do where it does not, or ends; none where its place
 * is missing or stale, taken away then.
 */
async function tableThere(options: TableOptions, root: string): Promise<{ running: string; } | TableRefusal | undefined>
{
    const place = readPlace(options.home, root);

    if (place === undefined) {
        return undefined;
    }

    const probed = await probeTable(place, options.version, knockWait);

    if (probed === "nobody") {
        removePlace(options.home, root, place.token);
        return undefined;
    }

    if (probed === "silent" || ("refused" in probed && probed.refused !== "ending")) {
        return refusal(`the table of ${root} (process ${place.pid}) does not answer: end that process, then run rpg table again.`, "table-silent", { root, pid: String(place.pid) });
    }

    return "refused" in probed ? refusal(`the table of ${root} is ending: run rpg table again in a moment.`, "table-ending", { root }) : { running: place.url };
}

/**
 * A table of the campaign started beside this one, as two started together, looked for again for about a second, once this one could not have its page or
 * its socket; what the last look found, if anything.
 */
async function tableAfterAll(options: TableOptions, root: string): Promise<{ running: string; } | TableRefusal | undefined>
{
    let last: { running: string; } | TableRefusal | undefined;

    const look = async (): Promise<{ running: string; } | undefined> => {
        last = await tableThere(options, root);
        return last !== undefined && "running" in last ? last : undefined;
    };

    return lookUntil(look, () => last, { within: lookAgainFor, every: lookAgainEvery, now: options.now });
}

/** The table's context, its page, its seat and its own chat; where its page does not start, the table that serves it after all, or why not. */
async function openParts(options: TableOptions, root: string): Promise<Parts | { running: string; } | TableRefusal>
{
    // The chat at the table names the host and gives its environment, once there is a seat; the table's own chat and its page tell each other, once both are.
    let seat: Seat | undefined;
    let dashboard: Dashboard | undefined;
    const made = options.served ?? ((chat: ChatSide) => servedContext(chat, options.folder));
    const { context, session } = await made({ host: () => seat?.host(), environment: () => seat?.environment() ?? {} });
    // As no chat has sat yet: each chat's server makes its own.
    forgetChat(context);
    // The hosts' files as this engine writes them, before a chat opens: a host reads them as it starts, and a campaign an older engine made lacks what the table needs.
    // Codex's character agent where Codex trusts the campaign's fence (T-256): its table gives each chat of Codex that trust, never written in Codex's own
    // settings (T-532).
    withFiles(session, () => {
        const codex = codexPlaces(context);
        refreshHostFiles(root, hostInstructions(campaignKind(root)), context.platform, codex);
        const problem = context.userHome === undefined ? undefined : refreshUserHostFiles(context.userHome, context.platform, { root, codex, character: hostInstructions().character });

        if (problem !== undefined) {
            options.log?.(`The table could not set up Codex or Antigravity: ${problem}`);
        }
    });
    const environment = options.master?.environment ?? process.env;
    // Where a chat's host keeps its chats, by the chat's environment.
    const tableChatFolders = options.chatFolders ?? ((given: Record<string, string>) => hostChatFolders(given, homedir()));
    const chat: TableChat = tableChat({
        root,
        home: options.home,
        environment,
        platform: options.platform,
        userHome: homedir(),
        npmProgram: (host) => hostCommand(host, environment),
        // The marks of the master's words, read through the table's files as its commands read them.
        marks: (text) => withFiles(session, () => storyMarks(root, context, text)),
        sight: () => {
            const sight = withFiles(session, () => turnSight(root, context));
            return sight === undefined || dashboard === undefined ? sight : { ...sight, turn: dashboard.keepTurn() };
        },
        // Going back to a save, through the table's files: the chat the table opens after it is a new one, confirmed by the table (T-512).
        wentBackTo: () => withFiles(session, () => wentBackTo(root)),
        newChatBegun: () => withFiles(session, () => newChatBegun(root)),
        // An adventure being written, where the co-author's proposals before an ask are no work (T-511).
        writing: () => withFiles(session, () => campaignKind(root)) === "writing",
        clock: (since) => withFiles(session, () => realTimeNote(root, context, since)),
        // The pictures asked from the page, as they come or fail (T-328), and those the master made in a turn (T-243).
        picture: (page) => withFiles(session, () => pagePicture(root, context, page)),
        pictureRefused: (page, since) => withFiles(session, () => pictureRefusal(root, page, since)),
        picturesSet: (since) => withFiles(session, () => picturesSet(root, since)),
        pictureSeen: (page) => withFiles(session, () => pictureSeen(root, context, page)),
        // An adventure being written has no saves nor scenes: its git commit comes after each answer of the co-author's (T-456). The chats of either are
        // copied into the campaign once the turn settled, where the host of the chat that sits keeps them (T-482).
        answered: () => {
            copyAfterTurn(() => {
                const folders = context.chatFolders ?? tableChatFolders(seat?.environment() ?? {});

                if (folders !== undefined) {
                    withFiles(session, () => copyChatsFrom(root, folders, context.platform));
                }
            });

            if (withFiles(session, () => campaignKind(root)) === "writing") {
                void commitCampaign(root, `rpg: the co-author's answer, ${context.now().toISOString().slice(0, 16).replace("T", " ")} UTC`);
            }
        },
        ...options.master,
        // A chat sits that the table's own never gave a token: one opened by hand.
        elsewhere: () => seat?.taken() === true && !chat.gave(seat.environment()),
        changed: () => dashboard?.chatChanged(),
        switched: () => dashboard?.notify(),
        idle: () => dashboard?.deliver(),
        // The table's chat closed or ended: its server, still seated, leaves at once.
        left: (token) => {
            if (seat?.environment().RPG_TABLE_MASTER === token) {
                void seat.clear();
            }
        },
        ...(options.log === undefined ? {} : { log: options.log }),
        ...(options.logFile === undefined ? {} : { logFile: options.logFile }),
    });
    // The way back to the campaigns: the launcher, started from the page where none answers.
    const launcher = options.launcher === undefined ? {} : { launcher: options.launcher };
    // The page a chat of the campaign serves is asked for, and served here.
    dashboard = await startDashboard(context, session, { ...launcher, ...options.dashboard, master: chat, takeOver: true, opensPhone: true });
    // As the campaign changes, a picture asked from the page that came or failed, or one the master made in a turn, is said in the chat.
    session.onChange(() => {
        if (chat.awaitsPictures()) {
            void session.ready().then(() => chat.campaignChanged());
        }
    });

    if (dashboard === undefined) {
        session.close();
        return await tableAfterAll(options, root) ?? await pageRefusal(root, options);
    }

    context.voices = chat.voices;
    showPage(context, dashboard);
    seat = tableSeat(context, dashboard, tableChatFolders);
    return { root, context, session, dashboard, seat, chat };
}

/** Why the table has no page: a chat of the campaign that did not give it, as one of an older engine, or no port free; with what to do. */
async function pageRefusal(root: string, options: TableOptions): Promise<TableRefusal>
{
    if (await campaignPageElsewhere(root, options.dashboard?.ports ?? campaignPorts(root)) !== undefined) {
        return refusal(
            "a chat of this campaign that is still open serves its page and did not give it, as one started before RPG Engine was updated: close "
                + "that chat's app (Claude Code, Codex, a terminal), or restart the computer, then open the campaign again.",
            "page-kept-by-chat",
        );
    }

    return refusal(`no port is free for the page of ${root}: close the programs that serve pages on this computer, or restart it, then open the campaign again.`, "no-port", { root });
}

/** A refusal of `rpg table`: its words after its name, as a terminal reads them, with their code and the code's values. */
function refusal(words: string, code: string, values?: Record<string, string>): TableRefusal
{
    return { refused: `rpg table: ${words}`, code, ...(values === undefined ? {} : { values }) };
}

/** The table at work once its page serves: its socket listening and its place written, its door open, its watch for when to end. */
async function atWork(options: TableOptions, parts: Parts): Promise<Opened>
{
    const { root, context, session, dashboard, seat, chat } = parts;
    const socket = tableSocket(options.home, root, options.platform);
    const place: TablePlace = { root, pid: process.pid, version: options.version, socket, token: newToken(), url: dashboard.url };
    const log = options.log ?? (() => undefined);
    const now = options.now ?? Date.now;
    // The knocks not seated yet, which the end closes.
    const knocking = new Set<Socket>();
    let lastBusy = now();
    let outdated = false;
    let ending: Promise<void> | undefined;
    let markEnded: () => void = () => undefined;
    const ended = new Promise<void>((done) => (markEnded = done));

    const end = (why: string): Promise<void> => {
        ending ??= (async () => {
            clearInterval(looking);
            await turnStopped(chat);
            chat.release();
            listener.close();
            await seat.clear();
            knocking.forEach((knocked) => knocked.destroy());
            await dashboard.close();
            session.close();
            removePlace(options.home, root, place.token);
            log(`The table of ${root} ended: ${why}.`);
            markEnded();
        })();
        return ending;
    };

    const game = (): boolean => withFiles(session, () => campaignKind(root)) === "game";
    const door: Door = { place, version: options.version, seat, chat, helloWait: options.helloWait ?? helloWait, log, end, ending: () => ending !== undefined, game };
    const listener = createServer((knocked) => {
        knocking.add(knocked);
        knocked.once("close", () => knocking.delete(knocked));
        void welcome(knocked, door).then((sat) => {
            if (sat) {
                lastBusy = now();
            }
        }).catch((error: unknown) => {
            knocked.destroy();
            log(`A chat at the table failed: ${error instanceof Error ? error.message : String(error)}.`);
        });
    });

    // Off Windows the socket is a file of the tables' folder, which a computer that never had a table lacks.
    makeTablesFolder(options.home);
    const listened = await listenAt(listener, socket, options.platform);

    if (listened !== undefined) {
        await dashboard.close();
        session.close();
        return await tableAfterAll(options, root) ?? (listened === "EADDRINUSE"
            ? refusal(`another program listens at ${socket}, where the table of ${root} would: end the rpg table of this campaign still running, then start it again.`, "socket-taken", { socket, root })
            // The system's own code for why it cannot listen there, as it gave it.
            : refusal(`the table of ${root} cannot listen at ${socket} (${listened}).`, "socket-failed", { root, socket, why: listened }));
    }

    listener.on("error", () => undefined);
    writePlace(options.home, place);
    removeRefusal(options.home, root);
    // The code of a package changed on disk since the table loaded it: the next start loads it, once no call and no turn of its own chat runs.
    context.codeOutdated = () => (outdated = true);
    // How long the table waits with no page: a moment once a page came and left, longer while its first has not come.
    let paged = false;
    const idleFor = (): number => (paged ? options.gone ?? Math.min(gone, options.idle ?? idle) : options.idle ?? idle);
    // The table's own chat with no page for as long: its turn is stopped; out of a turn it is closed, its seat frees, and the table's own end follows.
    let chatBusy = now();
    const looking = setInterval(() => {
        paged ||= dashboard.pages() > 0;

        if (dashboard.pages() > 0) {
            chat.followWork();
        }

        if (!chat.active() || dashboard.pages() > 0) {
            chatBusy = now();
        } else if (now() - chatBusy >= idleFor() && chat.inTurn()) {
            chatBusy = now();
            chat.stop();
            log(`The table stopped its chat's turn: its page went.`);
        } else if (now() - chatBusy >= idleFor() && !chat.writing()) {
            chat.release();
            log(`The table closed its chat with the master: no turn and no page.`);
        }

        if (outdated && (context.chat?.calls ?? 0) === 0 && !chat.inTurn()) {
            void end("the code of a package of the campaign changed on disk since the table loaded it");
        } else if (seat.taken() || dashboard.pages() > 0 || programsAtWork()) {
            lastBusy = now();
        } else if (now() - lastBusy >= idleFor()) {
            void end(paged ? "its last page went, with no chat" : `no chat and no page for ${Math.round(idleFor() / 1000)} s`);
        }
    }, options.idleEvery ?? idleEvery);

    log(`The table of ${root} serves its page at ${dashboard.url}; its chats come through ${socket}.`);
    return { url: dashboard.url, place, ended, end, closeChat: () => chat.release() };
}

/**
 * The chat's turn in course stopped, as the player's Stop does, and waited for: the host ends it, or the master ends the chat, within its own wait. By the
 * real clock, as the host's.
 */
async function turnStopped(chat: TableChat): Promise<void>
{
    if (chat.inTurn()) {
        chat.stop();
        await lookUntil(() => Promise.resolve(chat.inTurn() ? undefined : true), () => false, { within: turnStopWait, every: 50 });
    }
}

/**
 * Listens at the table's socket: undefined once it does, else the error's code. A socket file left by a table that ended without its cleanup is taken away
 * once nothing answers at it, and listened at again; never one where something answers.
 */
async function listenAt(server: Server, socket: string, platform: string): Promise<string | undefined>
{
    const first = await listening(server, socket);

    if (first !== "EADDRINUSE" || platform === "win32") {
        return first;
    }

    const knocked = await knock(socket, knockWait);

    if (knocked !== "nobody") {
        if (knocked !== "slow") {
            knocked.destroy();
        }

        return first;
    }

    removeSocketFile(socket, platform);
    return listening(server, socket);
}

/** Whether the socket server listens at its path: undefined once it does, else the error's code, as where another process does already. */
function listening(server: Server, path: string): Promise<string | undefined>
{
    return new Promise((done) => {
        const failed = (error: NodeJS.ErrnoException): void => done(error.code ?? error.message);
        server.once("error", failed);
        server.listen(path, () => {
            server.off("error", failed);
            done(undefined);
        });
    });
}
