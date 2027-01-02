// `rpg launcher`: a light process apart from any campaign that lists the campaigns of this computer, makes one and opens one by starting its table, then
// its page in a window of its own; its own page opens in a window of its own too. It ends by itself once no page has listened and nothing has asked for a while. Two started together end as one.
import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { homedir } from "node:os";
import { chatFolders } from "../../chats/index.ts";
import { chooseFolder, type ChosenFolder, type FolderAsked, systemConfirm } from "../../confirm/index.ts";
import { type ChatFolders, type Context, defaultContext, type Helpers, packagesFolder, userDataFolder } from "../../core/context.ts";
import { downloadBytes } from "../../core/download.ts";
import type { HostId } from "../../core/hosts.ts";
import { childrenEnded, guardProcess } from "../../core/process.ts";
import { refusalWords } from "../../core/refusal.ts";
import { getVersion } from "../../core/version.ts";
import { lookUntil } from "../../core/wait.ts";
import { type FolderApp, oneWindowAtATime, openFolder, openWindow, realSystem, vsCodeProgram, type WindowOpener } from "../../desktop/index.ts";
import { accessKeeper, hostCommand, programsAtWork, programStamp } from "../../helpers/index.ts";
import { askModels, type HostOffered, hostProgram, hostsOffered, type MasterModel, modelKeeper } from "../../master/index.ts";
import { npmPackages } from "../../packages/index.ts";
import { answers, builtPage, listen, sendJson } from "../page/index.ts";
import { hostPlayedIn, probeTable, programsWait, type TablePlace } from "../table/index.ts";
import { type CampaignShown, listCampaigns } from "./campaigns.ts";
import { copyListedChats } from "./chats.ts";
import type { TableStarter } from "./open.ts";
import { type LauncherPlace, readLauncher, removeLauncher, writeLauncher } from "./place.ts";
import { answerLauncher, type LauncherServed } from "./routes.ts";
import { findLauncher, type LauncherProbed, type LauncherThere } from "./start.ts";
import { isUnfinished, removeUnfinished } from "./unfinished.ts";

/** A launcher at work: its page's link, its place, its end, and what ends it. */
export interface Launcher
{
    url: string;
    place: LauncherPlace;
    /** Done once it ended, its pages closed and its place gone. */
    ended: Promise<void>;
    end(why: string): Promise<void>;
}

/** What the launcher takes from outside; `rpg launcher` gives this computer's, the tests their own. */
export interface LauncherOptions
{
    /** The engine's data folder, where the launcher's and the tables' places are, and the list of campaigns. */
    home: string;
    /** The player's home, where the folder of new campaigns is. */
    userHome: string;
    platform: string;
    version: string;
    /** The context `rpg init` makes a campaign with: the game systems installed, above all. */
    context: Context;
    /** The ports to try, in turn. */
    ports?: number[];
    /** The folder of the built page. */
    page?: string;
    /** How long the launcher waits with no page and no request before it ends, and how often it looks, in ms. */
    idle?: number;
    idleEvery?: number;
    /** How long it waits once its last page went, never longer than `idle`, in ms. */
    gone?: number;
    /** How long a launcher just started looks for another started beside it, in ms. */
    lookAgainFor?: number;
    now?: () => number;
    log?: (line: string) => void;
    /** How a campaign's table starts and is asked after. */
    tables?: Partial<Omit<TableStarter, "home" | "version">>;
    /** Whether a campaign's table answers at its place, for the list. */
    answers?: (place: TablePlace) => Promise<boolean>;
    /** How a campaign's folder is reached, for the list: settled once its disk answered. */
    reach?: (root: string) => Promise<unknown>;
    /** The system's window that chooses a folder. */
    pick?: (asked: FolderAsked) => Promise<ChosenFolder>;
    /** The hosts a campaign's first chat may open in. */
    hosts?: () => HostOffered[];
    /** Codex and Claude Code on this computer: how each host's account stands, its sign-in and its installation; without them the page reads none. */
    helpers?: Helpers;
    /** Asks a launcher at a place which engine it runs. */
    probe?: (place: LauncherPlace) => Promise<LauncherProbed>;
    /** Opens a campaign's page in an application window of its own: the browser's, placed and sized for a campaign. */
    openWindow?: WindowOpener;
    /** Opens a campaign's folder in the file manager or in VS Code. */
    openFolder?: (folder: string, app: FolderApp) => Promise<boolean>;
    /** Whether VS Code is on this computer. */
    vsCode?: () => boolean;
    /** Where the AI apps keep their chats, which the launcher copies into each campaign it lists as it starts (T-482); none, as in tests, copies none. */
    chatFolders?: ChatFolders;
}

/** A launcher opened, the link of one of this engine there already, one of another engine there, or why it could not start. */
export type LauncherOpened = Launcher | { running: string; } | { other: LauncherPlace & { answered: string; }; } | { refused: string; };

/**
 * What `rpg launcher` may be given besides this computer's own, how the process exits on an error nothing caught, and how long the programs it started have
 * to end by themselves before it exits, in ms; the tests give their own.
 */
export type LauncherRunOptions = Partial<LauncherOptions> & { exit?: (code: number) => void; programsWait?: number; };

// The launcher's ports: a few of its own, then any the system gives.
const launcherPorts = [5750, 5751, 5752, 5753, 5754, 5755, 5756, 5757, 5758, 5759, 0];
// A launcher ends as its last window closes, the few seconds a page takes to load again aside; one whose page never came, half a minute after it started.
const idle = 30_000;
const gone = 3000;
const idleEvery = 1000;
// How long a table may take to answer whether it is there, for the list.
const listProbeWait = 500;
// How long a launcher just started looks for one started beside it, as two double clicks start them, and how often.
const lookAgainFor = 1000;
const lookAgainEvery = 100;
// How long a launcher waits for one starting at its place to answer as the launcher: it does once it looked around, within about a second.
const startingWait = 5000;
// What the page reads where a request failed in a way nobody foresaw: the launcher goes on.
const failedWords = refusalWords("RPG Engine's launcher could not do that. Try again; if it happens again, close its window, run rpg launcher in a terminal and read what it says.", "launcher-failed");

/**
 * `rpg launcher`: its link on stdout once it serves, or the link of the one of this engine already there; what happens on stderr. Its exit code: 0 once it
 * ended, as after a while with no page, or on Ctrl+C; 1 when it could not start, or one of another engine is there, or on an error nothing caught. Either
 * end waits for the programs it started to end by themselves, `programsWait` at most, and logs how they did.
 */
export async function runLauncher(given: LauncherRunOptions = {}): Promise<number>
{
    const log = (line: string): boolean => process.stderr.write(`${line}\n`);
    const userHome = given.userHome ?? homedir();
    // The programs whose accounts the page reads, signs in and installs are the caller's to give: `rpg launcher` gives this computer's.
    // npm, which installs one of our game systems chosen for a new campaign where this computer lacks it; and what brings an adventure: the web, and the
    // window that asks the player's yes to an extension it needs which is not ours.
    const context: Context = { ...defaultContext(userHome), packages: npmPackages(packagesFolder()), download: downloadBytes, confirm: systemConfirm(process.platform, process.env) };
    const options: LauncherOptions = { home: userDataFolder(), userHome, platform: process.platform, version: getVersion(), context, log, chatFolders: chatFolders(process.env, userHome), ...given };
    const opened = await openLauncher(options);

    if ("refused" in opened) {
        options.log?.(opened.refused);
        return 1;
    }

    if ("other" in opened) {
        options.log?.(`rpg launcher: the launcher of RPG Engine ${opened.other.answered} runs at ${opened.other.url}: rpg open ends it and starts this one.`);
        return 1;
    }

    if ("running" in opened) {
        process.stdout.write(`${opened.running}\n`);
        return 0;
    }

    process.stdout.write(`${opened.url}\n`);
    const stop = (): void => void opened.end("stopped");
    const cleanup = (): void => removeLauncher(options.home, opened.place.token);
    const said = (line: string): void => options.log?.(line);
    const wait = given.programsWait ?? programsWait;
    const unguard = guardProcess("rpg launcher", "the launcher", said, cleanup, given.exit ?? ((code) => process.exit(code)), wait);
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    await opened.ended;
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    // As the table: the AI apps asked for their models or signing in end by themselves before this process's exit stops them.
    await childrenEnded("the launcher", wait, said);
    unguard();
    return 0;
}

/**
 * Opens the launcher: its page served and its place written; the link of one there already, or of one started beside it, which this one leaves the place to;
 * a refusal where one is there and does not answer, or no port is free.
 */
export async function openLauncher(options: LauncherOptions): Promise<LauncherOpened>
{
    const there = await launcherThere(options);

    if (there !== undefined) {
        return there;
    }

    for (const port of options.ports ?? launcherPorts) {
        // A port another program answers at, even on ::1, is its: a browser asking localhost could reach it instead.
        if (port !== 0 && await answers(port)) {
            continue;
        }

        const server = createServer();
        const listening = await listen(server, port);

        if (listening === undefined) {
            continue;
        }

        // Another launcher may have written its place since this one looked, as one started in the same instant, at the port before.
        const beside = await launcherThere(options);

        if (beside !== undefined) {
            await new Promise((done) => server.close(done));
            return beside;
        }

        const { settle, ...launcher } = atWork(server, listening, options);
        const after = await launcherAfterAll(options, launcher.place);

        if (after !== undefined) {
            await launcher.end("another launcher started beside it");
            return after;
        }

        settle();
        clearOnStart(options);
        copyChatsOnStart(options);
        return launcher;
    }

    return { refused: "rpg launcher: no port is free on this computer for the launcher's page. Close the programs you do not need, or restart the computer, then try again." };
}

/** The campaign a launcher that is gone left halfway taken away; what keeps it on the disk leaves it to the next. */
function clearOnStart(options: LauncherOptions): void
{
    try {
        removeUnfinished(options.home);
    } catch (error) {
        options.log?.(`The launcher could not take away a campaign left halfway: ${error instanceof Error ? error.message : String(error)}`);
    }
}

/**
 * The chats of the campaigns in the list copied into each, in the background once the launcher keeps its place: never what its start or its pages wait for.
 * Whether each table answers is not asked: a campaign open meanwhile copies its own too, the same.
 */
function copyChatsOnStart(options: LauncherOptions): void
{
    const folders = options.chatFolders;

    if (folders === undefined) {
        return;
    }

    const where = { home: options.home, userHome: options.userHome, answers: async () => false, ...(options.reach === undefined ? {} : { reach: options.reach }) };
    setTimeout(() => {
        copyListedChats(where, folders, options.platform).then((written) => {
            if (written > 0) {
                options.log?.(`The launcher copied ${written} chats of the AI apps into their campaigns.`);
            }
        }, () => undefined);
    }, 0);
}

/**
 * The launcher at its place: its link, one of another engine, or a refusal where it does not answer; none where there is none, or where the place is this
 * one's own, by its token. One that is starting is asked again until it answers as the launcher, a few seconds at most.
 */
async function launcherThere(options: LauncherOptions, own?: string): Promise<LauncherOpened | undefined>
{
    let last: LauncherThere | undefined;
    const { there } = await lookUntil(
        async () => {
            last = await findLauncher(options.home, options.probe);
            return last?.starting === true && last.token !== own ? undefined : { there: last };
        },
        () => ({ there: last }),
        { within: startingWait, every: lookAgainEvery },
    );

    if (there === undefined || there.token === own) {
        return undefined;
    }

    if (there.answered === undefined) {
        return { refused: `rpg launcher: RPG Engine's launcher at ${there.url} (process ${there.pid}) is there but does not answer: end that process, then run rpg launcher again.` };
    }

    return there.answered === options.version ? { running: there.url } : { other: { ...there, answered: there.answered } };
}

/**
 * A launcher started beside this one, looked for about a second once this one wrote its place: the one whose place stays, which the other started in the same
 * instant wrote after this one's. A place left by one that is gone is taken away, and this one's written again.
 */
async function launcherAfterAll(options: LauncherOptions, own: LauncherPlace): Promise<LauncherOpened | undefined>
{
    const look = async (): Promise<LauncherOpened | undefined> => {
        const place = readLauncher(options.home);

        if (place?.token === own.token) {
            return undefined;
        }

        const there = await launcherThere(options, own.token);

        if (there === undefined) {
            writeLauncher(options.home, own);
        }

        return there !== undefined && !("refused" in there) ? there : undefined;
    };

    return lookUntil(look, () => undefined, { within: options.lookAgainFor ?? lookAgainFor, every: lookAgainEvery });
}

/** The launcher at work once it listens: its place written, its routes answering, its watch for when to end; settled once it keeps its place. */
function atWork(server: Server, port: number, options: LauncherOptions): Launcher & { settle(): void; }
{
    const now = options.now ?? Date.now;
    const log = options.log ?? (() => undefined);
    const url = `http://127.0.0.1:${port}`;
    const place: LauncherPlace = { pid: process.pid, version: options.version, url, token: randomBytes(16).toString("hex") };
    const environment = process.env;
    const pages = new Set<ServerResponse>();
    // The portraits of the campaigns listed, by the names of their addresses: the only pictures the launcher serves.
    const portraits = new Map<string, string>();
    let lastBusy = now();
    let ending: Promise<void> | undefined;
    let markEnded: () => void = () => undefined;
    const ended = new Promise<void>((done) => (markEnded = done));
    const places = { environment, platform: options.platform, userHome: options.userHome, npmProgram: (host: HostId) => hostCommand(host, environment) };
    const notify = (): void => pages.forEach((page) => page.write("event: changed\ndata: {}\n\n"));
    // The models each host offers, asked of it in the engine's data folder, which is no campaign's; never while its program is being replaced.
    const ask = (host: HostId): Promise<MasterModel[]> => (access?.updating(host) === undefined ? askModels(host, { ...places, folder: options.home, log }) : Promise.resolve([]));
    const models = modelKeeper({ ask, changed: notify, now });
    // Each host's account, looked at in the background: a page never waits for a program's status; once it changes, the host's models are asked again.
    const access = options.helpers === undefined
        ? undefined
        : accessKeeper({
            helpers: options.helpers,
            changed: notify,
            accountChanged: (host) => models.forget(host),
            program: (host) => hostProgram(host, places),
            playedIn: (host) => hostPlayedIn(options.home, host),
            log,
            now,
        });

    const listed = (host: HostId): MasterModel[] => {
        const program = hostProgram(host, places);
        return models.models(host, program === undefined ? undefined : programStamp(program));
    };

    const offered = options.hosts ?? (() => hostsOffered((host) => hostProgram(host, places) !== undefined, undefined, listed));
    // A campaign being opened stops looking for its table once the launcher quits.
    const tables: TableStarter = { home: options.home, version: options.version, quitting: () => ending !== undefined, ...options.tables };

    const end = (why: string): Promise<void> => {
        ending ??= (async () => {
            served.stopMaking?.abort();
            clearInterval(looking);
            pages.forEach((page) => page.end());
            await new Promise((done) => {
                server.close(done);
                server.closeAllConnections();
            });
            removeLauncher(options.home, place.token);
            log(`The launcher ended: ${why}.`);
            markEnded();
        })();
        return ending;
    };

    const served: LauncherServed = {
        port,
        version: options.version,
        page: options.page ?? builtPage,
        token: place.token,
        userHome: options.userHome,
        home: options.home,
        pages,
        campaigns: async (): Promise<CampaignShown[]> => {
            const { faceReader } = await import("./faces.ts");
            const face = await faceReader(options.context, portraits);
            const listed = await listCampaigns({
                home: options.home,
                userHome: options.userHome,
                answers: options.answers ?? (async (table) => typeof await probeTable(table, options.version, listProbeWait) === "object"),
                ...(options.reach === undefined ? {} : { reach: options.reach }),
                face,
            });
            // One still being made is no campaign yet.
            return listed.filter((campaign) => !isUnfinished(options.home, campaign.root));
        },
        portraits,
        hosts: () => offered().map((host) => (access === undefined ? host : { ...host, ...access.access(host.id) })),
        ...(access === undefined ? {} : { access }),
        pick: options.pick ?? ((asked) => chooseFolder(options.platform, environment, asked)),
        picking: false,
        settled: false,
        making: { userHome: options.userHome, context: options.context, now: () => new Date(now()), models: (host) => models.known(host), tables },
        asking: false,
        opening: false,
        openWindow: oneWindowAtATime(options.openWindow ?? campaignWindow(options.platform)),
        openFolder: options.openFolder ?? ((folder, app) => openFolder(folder, app, options.platform, environment)),
        vsCode: options.vsCode ?? (() => vsCodeProgram(options.platform, environment, realSystem.exists) !== undefined),
        notify,
        quit: () => void end("asked to quit"),
    };

    // Whatever fails in a route is the launcher's to log: the page reads what to do, and the launcher goes on.
    server.on("request", (request: IncomingMessage, response: ServerResponse) => {
        lastBusy = now();
        answerLauncher(request, response, served).catch((error: unknown) => {
            log(`The launcher could not answer ${request.method ?? ""} ${request.url ?? ""}: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
            sendJson(response, 500, failedWords);
        });
    });

    // How long it waits with no page: a moment once a page came and left, longer while its first has not come.
    let paged = false;

    const looking = setInterval(() => {
        const waitFor = paged ? options.gone ?? Math.min(gone, options.idle ?? idle) : options.idle ?? idle;

        if (pages.size > 0) {
            paged = true;
            lastBusy = now();
            access?.followWork();
        } else if (programsAtWork() || served.stopMaking !== undefined) {
            lastBusy = now();
        } else if (now() - lastBusy >= waitFor) {
            void end(paged ? "its last page went" : `no page and no request for ${Math.round(waitFor / 1000)} s`);
        }
    }, options.idleEvery ?? idleEvery);
    looking.unref();

    writeLauncher(options.home, place);
    log(`The launcher serves its page at ${url}.`);
    return { url, place, ended, end, settle: () => void (served.settled = true) };
}

/**
 * A campaign's window as the launcher takes it: opened only where it was seen, as the launcher's own window then closes for it; where it was not, that window
 * goes to the campaign's page itself, so that the player is never left with none.
 */
export function campaignWindow(platform: string, open: typeof openWindow = openWindow): WindowOpener
{
    return async (address, kind) => {
        const opening = await open(address, kind, platform);
        return opening.opened === "window" && opening.unseen !== true;
    };
}
