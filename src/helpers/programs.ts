// Codex and Claude Code with the player's own login (D-424, D-425): found on the PATH, in the engine's folder or inside a desktop app, installed there with
// npm, never globally, as OpenCode is (D-587), and signed in by the player in the browser; started through the shell from a folder of no campaign, without
// the chat's variables or an API key.
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import type { AppName, AppProgram, HelperFailure, HelperLogin, HelperName, Helpers, HelperState, PicturesReady } from "../core/context.ts";
import { engineArguments } from "../core/engine-script.ts";
import { isProgramStub } from "../core/files.ts";
import { type HostId, hostIds, hosts } from "../core/hosts.ts";
import { claimMark, markHolder, passMark, proveAlive, releaseMark } from "../core/process-mark.ts";
import { endingOf, stopGently, stopTree, whenEnded } from "../core/process.ts";
import { isNewerVersion } from "../core/version.ts";
import { desktopProgram } from "./desktop.ts";
import { lastSaid, newestKeeper, programVersion, runProgram, updateArguments, type UpdateCode, type UpdateWay, updateWay } from "./updates.ts";

// The npm package of each program, and its name for the player.
const packages: Record<AppName, string> = { codex: "@openai/codex", claude: "@anthropic-ai/claude-code", opencode: "@opencode/cli" };
const programNames: Record<AppName, string> = { codex: "Codex", claude: "Claude Code", opencode: "OpenCode" };

/**
 * Why a sign-in failed or did not start, beside the words, for a page to say it in its own language: `elsewhere`, another window of the engine has it under
 * way, and nothing failed; with `signin-said` what the program said last, and with `signin-failed` any other words, as an error's, are the value `why`.
 */
export type SignInCode = "elsewhere" | "signin-ending" | "app-missing" | "signin-timeout" | "signin-stopped" | "signin-said" | "signin-failed";

/** Why an installation failed or did not start, as for a sign-in: with `app-install-said` what npm said last is the value `why`. */
export type InstallCode = "elsewhere" | "app-install-stopped" | "app-install-said" | "app-install-failed";

// Why a sign-in fails or does not start, and an installation fails, each written once: the words with their code and its values. The program's name for the
// player is the value `host`; what the program or npm said last is the value `why`, as it came.
const signInFailure = (code: SignInCode, why: string, values?: Record<string, string>): HelperFailure => ({ why, code, ...(values === undefined ? {} : { values }) });
const installFailure = (code: InstallCode, why: string, values?: Record<string, string>): HelperFailure => ({ why, code, ...(values === undefined ? {} : { values }) });
const named = (name: AppName): Record<string, string> => ({ host: programNames[name] });

// What a sign-in and an installation answer where another process of the engine has one under way.
const signInElsewhere = (name: HelperName): HelperFailure =>
    signInFailure("elsewhere", `a sign-in to ${programNames[name]} is already under way in another window of RPG Engine: finish it there, or close that window, then try again`, named(name));
// One app is installed or updated at a time on a computer: the value `host` is the app at work there, often another than the one asked, `work` what is done to it.
const workElsewhere = ({ host, work }: AppWork): HelperFailure =>
    installFailure("elsewhere", `${host} is being ${work === "update" ? "updated" : "installed"} in another window of RPG Engine: wait for it to end there, then try again`, { host, work });
const installElsewhere = installFailure("elsewhere", "an installation is already under way in another window of RPG Engine: wait for it to end there, then try again");

const signInEnding = (name: HelperName): HelperFailure => signInFailure("signin-ending", `the sign-in to ${programNames[name]} just stopped is still ending: try again in a few seconds`, named(name));
const notHere = (name: HelperName): HelperFailure => signInFailure("app-missing", `${programNames[name]} is not on this computer`, named(name));
const signInTimedOut = signInFailure("signin-timeout", "the sign-in waited ten minutes, and the player did not finish it");
const signInStopped = signInFailure("signin-stopped", "the sign-in stopped");
const signInSaid = (said: string): HelperFailure => signInFailure("signin-said", `it said: ${said}`, { why: said });
const npmStopped = (name: AppName): HelperFailure => installFailure("app-install-stopped", `npm stopped without installing ${packages[name]}`, { package: packages[name] });
const npmSaid = (said: string): HelperFailure => installFailure("app-install-said", `npm said: ${said}`, { why: said });

// Why an update fails, as for an installation; the program's name for the player is the value `host`.
const updateFailure = (code: UpdateCode, why: string, values?: Record<string, string>): HelperFailure => ({ why, code, ...(values === undefined ? {} : { values }) });

// How long the player has to sign in, in the browser that opened (neither program stops waiting by itself).
const loginWait = 10 * 60 * 1000;

// How long install waits for the sign-in's link, or its end, before it answers: the probe's printed its link at once.
const linkWait = 5000;

// How long an installation may take: the probe's took 13 to 21 seconds.
const installWait = 5 * 60 * 1000;

// How long a program's own update may take: it downloads hundreds of megabytes.
const updateWait = 15 * 60 * 1000;

// The argument of the command line that updates a program, as cli.ts takes it: not a command, only what updateApart starts.
const updateArgument = "--update-app";

// How long a program may take to say its status or its version.
const statusWait = 15_000;

// How long Codex may take to queue a message: the probe's took well under a second.
const queueWait = 15_000;

// Off Windows a line of the shell leads a group of its own: stopped, the program the shell started goes with it, where the shell alone would go and leave it.
const ownGroup = process.platform !== "win32";

// The sign-ins under way, or failed and not yet told, by program; the installations under way; how each program stood when last asked; how many times one
// came ready here, after which the makers of pictures ask again; and the last installation or update asked here, which the next waits for, and how many run or wait.
const logins = new Map<HelperName, LoginRun>();
// The programs whose sign-in program still runs, cancelled or out of time ones too, as it ends gently: another started meanwhile would write the same sign-in.
const signingIn = new Map<HelperName, ChildProcess>();
const installs = new Map<AppName, Promise<HelperFailure | undefined>>();
const states = new Map<HelperName, HelperState>();
let changes = 0;
let lastWork: Promise<unknown> = Promise.resolve();
let works = 0;

/** An app being installed or updated: its name for the player, and which of the two. */
interface AppWork
{
    host: string;
    work: "install" | "update";
}

/** A sign-in under way, or failed and not yet told: how it stands, its program, who waits for its end, and how it is stopped. */
interface LoginRun
{
    login: HelperLogin;
    child?: ChildProcess;
    heard: ((login: HelperLogin) => void)[];
    stop?: () => void;
}

// A sign-in still waiting goes with the server: its own timer would never come.
process.once("exit", () => logins.forEach((run) => run.child !== undefined && run.login.state === "waiting" && stopTree(run.child.pid)));

/** The program behind a host that the engine signs in and installs itself; undefined for the others. */
export const hostHelper: Partial<Record<HostId, HelperName>> = { claudeCode: "claude", codex: "codex" };

/** The program the engine installs for a host, with a click (D-587); undefined for a host it does not install. */
export const hostApp: Partial<Record<HostId, AppName>> = { ...hostHelper, openCode: "opencode" };

/** Codex and Claude Code on this computer, the engine's own folder in `folder`, found in the folders of the `environment`'s PATH. */
export function computerHelpers(folder = toolsFolder(), environment: NodeJS.ProcessEnv = process.env): Helpers
{
    const tryInstall = (name: AppName): Promise<HelperFailure | undefined> => {
        // One installation of a program at a time: a call the host gave up on and asked again waits for the first.
        const running = installs.get(name) ?? alone(folder, { host: programNames[name], work: "install" }, () => installHelper(name, folder)).finally(() => installs.delete(name));
        installs.set(name, running);
        return running;
    };

    const newest = newestKeeper();

    return {
        appVersion: async (host, program) => {
            const version = await programVersion(program, appEnvironment(host));

            if (version === undefined) {
                return undefined;
            }

            const way = wayOf(host, program, folder, environment);
            const newer = await newest(host, packageOf(host), way.stable === true);
            return newer === undefined || !isNewerVersion(newer, version) ? { version } : { version, newer, by: way.by, ...(way.command === undefined ? {} : { command: way.command }) };
        },
        updateApp: async (host, program) => {
            // Said on the computer before anything runs: no window opens a chat with a program being replaced.
            const mark = markFile(folder, `update-${host}`);
            const work: AppWork = { host: hosts[host].name, work: "update" };

            if (!claimMark(mark)) {
                return workElsewhere(work);
            }

            try {
                // How the one before ended says nothing of this one.
                rmSync(endingFile(folder, host), { force: true });
                return await alone(folder, work, () => updateApart(host, program, folder, environment));
            } finally {
                releaseMark(mark);
            }
        },
        updatingApp: (host) => markHolder(markFile(folder, `update-${host}`)) !== undefined,
        workingOnApps: () => markHolder(markFile(folder, "install")) !== undefined,
        updateFailed: (host) => updateEnding(folder, host),
        state: (name) => helperState(name, folder, environment).state,
        look: async (name) => noteState(name, await lookAtHelper(name, folder, environment)),
        install: async (name) => (await tryInstall(name))?.why,
        tryInstall,
        login: async (name, ended) => {
            const run = logins.get(name);

            if (run?.login.state === "waiting") {
                if (ended !== undefined) {
                    run.heard.push(ended);
                }

                return run.login;
            }

            // A sign-in that failed after install answered is told once; the next call starts another.
            if (run?.login.state === "failed") {
                logins.delete(name);
                return run.login;
            }

            if (signingIn.has(name)) {
                return { state: "failed", ...signInEnding(name) };
            }

            // Found without starting anything, so that the sign-in starts in this very call, where a cancel at once reaches it.
            const line = helperLine(name, folder, environment);

            if (line === undefined) {
                return { state: "failed", ...notHere(name) };
            }

            // One sign-in of a program on this computer: another window of the engine, a table or the launcher, may have one under way.
            const mark = markFile(folder, `login-${name}`);

            if (!claimMark(mark)) {
                return { state: "failed", ...signInElsewhere(name) };
            }

            try {
                return await startLogin(name, line, linkWait, ended, () => releaseMark(mark));
            } catch (error) {
                releaseMark(mark);
                throw error;
            }
        },
        cancel: cancelLogin,
    };
}

/** Stops the sign-in of a program under way, its program and all it started, and forgets it; nothing where none is. */
export function cancelLogin(name: HelperName): void
{
    const run = logins.get(name);
    logins.delete(name);
    run?.stop?.();
}

/** Where the engine keeps the programs it installs: the player's local data, as they weigh hundreds of megabytes (D-425). */
function toolsFolder(): string
{
    const home = homedir();

    if (process.platform === "win32") {
        return join(process.env.LOCALAPPDATA || join(home, "AppData", "Local"), "rpg-engine", "tools");
    }

    return process.platform === "darwin"
        ? join(home, "Library", "Application Support", "rpg-engine", "tools")
        : join(process.env.XDG_DATA_HOME || join(home, ".local", "share"), "rpg-engine", "tools");
}

/**
 * The line that starts a program in the shell, found without starting anything: its name where a folder of the `environment`'s PATH has it, else its full
 * path in the engine's folder, else inside its desktop app; undefined where none has it.
 */
export function helperLine(name: HelperName, folder = toolsFolder(), environment: NodeJS.ProcessEnv = process.env): string | undefined
{
    if (onPath(name, environment)) {
        return name;
    }

    const installed = installedLine(name, folder);

    if (installed !== undefined) {
        return installed;
    }

    const inApp = desktopProgram(name, environment);
    return inApp === undefined ? undefined : `"${inApp}"`;
}

/**
 * How a program stands, from its own status, without spending anything; with the line that starts it. A status that says nothing, too slow, failed or not
 * read, is never signed out: it keeps how the program stood when last known here, and only where nothing is known reads as signed out.
 */
export function helperState(name: HelperName, folder = toolsFolder(), environment: NodeJS.ProcessEnv = process.env): { state: HelperState; line?: string; }
{
    const line = helperLine(name, folder, environment);

    if (line === undefined) {
        return { state: "missing" };
    }

    const status = spawnSync(`${line} ${statusArguments(name)}`, { shell: true, encoding: "utf8", timeout: statusWait, windowsHide: true, cwd: tmpdir(), env: helperEnvironment(name) });
    const said = statusSaid(name, { ended: status.error === undefined, stdout: status.stdout ?? "", stderr: status.stderr ?? "" });

    if (said !== undefined) {
        return { state: noteState(name, said), line };
    }

    // Found now, so never missing, whatever was known before.
    const known = states.get(name);
    return { state: known === undefined || known === "missing" ? "logged out" : known, line };
}

/**
 * How a program stands, as helperState says it, without holding the process: one program started, its status. It fails where the status says nothing, as one
 * that took too long or could not be read: not knowing is never signed out, which would send the player to sign in again.
 */
export async function lookAtHelper(name: HelperName, folder = toolsFolder(), environment: NodeJS.ProcessEnv = process.env, wait = statusWait): Promise<HelperState>
{
    const line = helperLine(name, folder, environment);

    if (line === undefined) {
        return "missing";
    }

    const said = statusSaid(name, await runLine(name, `${line} ${statusArguments(name)}`, wait));

    if (said === undefined) {
        throw new Error(`${name} did not say how it stands`);
    }

    return said;
}

/** Whether an installation or an update runs here, or waits its turn: this process does not end by itself meanwhile, which would leave a program without its setup. */
export function programsAtWork(): boolean
{
    return works > 0;
}

/** How many times a program came ready on this computer since the engine started: a maker that said no asks again after one. */
export function helperChanges(): number
{
    return changes;
}

/**
 * A maker's ready, as its `check` says it: asked once; a no again after a minute, only where the player may be waiting for it, as Settings and image, never on
 * every call of the master; and again at once after a program came ready here, as after the player signs in (D-424).
 */
export function knownReady(check: () => PicturesReady): (again?: boolean) => PicturesReady
{
    let known: { said: PicturesReady; at: number; changes: number; } | undefined;

    return (again) => {
        const late = again === true && Date.now() - (known?.at ?? 0) > 60_000;

        if (known === undefined || (!known.said.ready && (late || known.changes !== changes))) {
            known = { said: check(), at: Date.now(), changes };
        }

        return known.said;
    };
}

/** Whether a name given to a program's line between double quotes, as a model's, is read by every shell as itself: no quote, $, %, space or backtick. */
export function isProgramWord(value: string): boolean
{
    return /^[A-Za-z0-9][\w.:/@[\]-]{0,199}$/.test(value);
}

/**
 * The environment of a program: the chat's variables and any API key taken away, where its login and its shell are kept (D-342, D-425); and on Windows the shell
 * told not to look for programs in the folder it starts in, which could be a campaign's.
 */
export function helperEnvironment(name: AppName): NodeJS.ProcessEnv
{
    const own = Object.fromEntries(Object.entries(process.env).filter(([variable]) => !isDropped(name, variable)));
    return { ...own, NoDefaultCurrentDirectoryInExePath: "1" };
}

/**
 * Whether an environment holds, with a value, a credential a program's status is asked without, as an API key or a cloud provider of its own: a chat started
 * with it may play where that status says the player is signed out. Only these: the program's other variables, which its status is asked without too, as
 * a chat's own or a setting, sign nobody in.
 */
export function heldBack(name: HelperName, environment: NodeJS.ProcessEnv): boolean
{
    // Codex's app-server signs nobody in with OPENAI_API_KEY (tried with Codex 0.166.0); CODEX_API_KEY, not tried, is held as one that may.
    const credentials = name === "codex" ? /^CODEX_API_KEY$/i : /^(ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN|CLAUDE_CODE_OAUTH_TOKEN|CLAUDE_CODE_USE_(BEDROCK|VERTEX|FOUNDRY))$/i;
    return Object.entries(environment).some(([variable, value]) => value !== undefined && value !== "" && credentials.test(variable) && isDropped(name, variable));
}

// What a program's environment keeps of the player's though its name is among those left out.
const keptVariables = new Set(["CLAUDE_CONFIG_DIR", "CLAUDE_CODE_GIT_BASH_PATH", "CODEX_HOME"]);

/** Whether a variable is left out of a program's environment: never an API key (D-493), which pays by the call; only the player's own plan. */
function isDropped(name: AppName, variable: string): boolean
{
    // OpenCode is only asked its version here: nothing of the player's is held back.
    const dropped = name === "codex" ? /^(OPENAI_API_KEY|CODEX_API_KEY)$/i : name === "claude" ? /^(CLAUDE|ANTHROPIC)/i : undefined;
    return dropped !== undefined && !keptVariables.has(variable.toUpperCase()) && dropped.test(variable);
}

/** Whether a file or folder of the temporary folder is this user's own, never another's left to have the engine stop or run something; always on Windows. */
export function isOwn(path: string): boolean
{
    try {
        return process.getuid === undefined || statSync(path).uid === process.getuid();
    } catch {
        return false;
    }
}

/**
 * The environment of a program of the chat in use, as OpenCode or Antigravity: the chat's own, without the variables whose names `dropped` matches nor any that
 * names the `campaign`'s folder, and the PATH without its folders; the player's keys and settings stay. On Windows the shell does not look for programs in the
 * folder it starts in.
 */
export function chatEnvironment(dropped: RegExp, campaign = process.cwd()): NodeJS.ProcessEnv
{
    // The folder the chat runs in, a campaign's; never a root, which every path would name.
    const here = dirname(campaign) === campaign ? "\u0000" : campaign.toLowerCase().replace(/[\\/]+$/, "");

    // A folder of the PATH in the campaign: the campaign itself or one below it, never a sibling whose name begins the same.
    const inCampaign = (folder: string): boolean => {
        const path = folder.toLowerCase().replace(/[\\/]+$/, "");
        return path === here || path.startsWith(`${here}\\`) || path.startsWith(`${here}/`);
    };

    const kept = Object.entries(process.env).flatMap(([variable, value]): [string, string][] => {
        if (value === undefined || dropped.test(variable)) {
            return [];
        }

        if (variable.toUpperCase() === "PATH") {
            return [[variable, value.split(delimiter).filter((folder) => !inCampaign(folder)).join(delimiter)]];
        }

        return value.toLowerCase().includes(here) ? [] : [[variable, value]];
    });
    return { ...Object.fromEntries(kept), NoDefaultCurrentDirectoryInExePath: "1" };
}

/** Whether a sign-in program of this one still runs here, as one cancelled ends gently. */
export function signInRuns(name: HelperName): boolean
{
    return signingIn.has(name);
}

/**
 * The player's sign-in, started once and kept alive until it ends or ten minutes pass. It answers once the program printed its link, for a browser that did
 * not open, or ended, or after a few seconds; how it ends later is told by the next call. `released` is called once as its program is gone.
 */
export function startLogin(name: HelperName, line: string, wait = linkWait, ended?: (login: HelperLogin) => void, released?: () => void): Promise<HelperLogin>
{
    let free = released;

    // Only this sign-in's own program frees it: an older one that ends later never frees a newer one.
    const release = (): void => {
        if (signingIn.get(name) === child) {
            signingIn.delete(name);
        }

        free?.();
        free = undefined;
    };

    const child = spawn(`${line} ${name === "codex" ? "login" : "auth login"}`, { shell: true, detached: ownGroup, windowsHide: true, cwd: tmpdir(), env: helperEnvironment(name), stdio: ["pipe", "pipe", "pipe"] });
    const ending = endingOf(child);
    signingIn.set(name, child);
    const run: LoginRun = { login: { state: "waiting" }, child, heard: ended === undefined ? [] : [ended] };
    let said = "";
    let answer: ((login: HelperLogin) => void) | undefined;
    logins.set(name, run);

    const tell = (): void => {
        answer?.(run.login);
        answer = undefined;
    };

    const end = (login: HelperLogin): void => {
        clearTimeout(timer);

        if (logins.get(name) !== run) {
            return;
        }

        run.login = login;

        // Signed in: nothing to tell later, as the program now says it is ready; a failure waits for the next call, unless someone heard it already.
        if (login.state === "done" || run.heard.length > 0) {
            changes += login.state === "done" ? 1 : 0;
            logins.delete(name);
        }

        run.heard.forEach((hear) => hear(login));
        tell();
    };

    const hear = (chunk: string): void => {
        said += chunk;
        const link = /https:\/\/\S+/.exec(said)?.[0];

        if (link !== undefined && run.login.state === "waiting" && run.login.link === undefined) {
            run.login = { state: "waiting", link };
            tell();
        }
    };

    // Out of time or cancelled, the program ends gently first: it may be saving the player's sign-in (T-301).
    const timer = setTimeout(() => {
        void stopGently(ending);
        end({ state: "failed", ...signInTimedOut });
    }, loginWait);

    // Cancelled: forgotten already, so its close tells nobody; the first answer still comes, as it stood.
    run.stop = () => {
        clearTimeout(timer);
        void stopGently(ending);
    };

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", hear);
    child.stderr.on("data", hear);
    child.stdin.on("error", () => undefined);
    child.on("error", () => undefined);
    // Free for another sign-in only once this program is gone: one ending gently may still be saving the player's sign-in.
    child.once("exit", release);
    child.on("close", (code) => {
        release();
        const last = said.trim().split("\n").filter((one) => one.trim() !== "").at(-1)?.trim();
        end(code === 0 ? { state: "done" } : { state: "failed", ...(last === undefined ? signInStopped : signInSaid(last)) });
    });

    return new Promise((done) => {
        answer = done;
        setTimeout(tell, wait).unref();
    });
}

/** The line that starts a program installed in the engine's folder, from its package's own bin: node and a script, or the program itself; undefined where it is not there. */
export function installedLine(name: AppName, folder: string): string | undefined
{
    const file = packageBin(name, join(folder, "node_modules"));

    if (file === undefined) {
        return undefined;
    }

    return /\.[cm]?js$/i.test(file) ? `"${process.execPath}" "${file}"` : `"${file}"`;
}

/**
 * A program as it starts without a shell, for words the player wrote that no shell may read (D-495): node and its package's script, or the program itself;
 * from the engine's folder, else from npm's beside a folder of the PATH, else inside its desktop app. Undefined where none has it.
 */
export function helperCommand(name: AppName, folder = toolsFolder(), environment: NodeJS.ProcessEnv = process.env): { command: string; args: string[]; } | undefined
{
    // PATH whatever the case of its name, as Windows writes Path.
    const path = Object.entries(environment).find(([key]) => key.toUpperCase() === "PATH")?.[1];
    const folders = (path ?? "").split(delimiter).filter((one) => one !== "");
    const roots = [join(folder, "node_modules"), ...folders.flatMap((one) => [join(one, "node_modules"), join(one, "..", "lib", "node_modules")])];

    for (const root of roots) {
        const file = packageBin(name, root);

        if (file !== undefined) {
            return /\.[cm]?js$/i.test(file) ? { command: process.execPath, args: [file] } : { command: file, args: [] };
        }
    }

    const inApp = desktopProgram(name, environment);
    return inApp === undefined ? undefined : { command: inApp, args: [] };
}

/**
 * The program of an AI host the engine installs, as helperCommand finds it: Claude Code's, Codex's and OpenCode's, in the engine's folder, as npm installed
 * it beside a folder of the environment's PATH, or inside a desktop app; undefined for another host, or where it is not there.
 */
export function hostCommand(host: HostId, environment: NodeJS.ProcessEnv = process.env, folder = toolsFolder()): { command: string; args: string[]; } | undefined
{
    const name = hostApp[host];
    return name === undefined ? undefined : helperCommand(name, folder, environment);
}

/** Queues a message in a Codex thread, as the player's own (D-495): whether Codex took it, in fifteen seconds at most. */
export function queueInCodex(thread: string, message: string, folder = toolsFolder()): Promise<boolean>
{
    const codex = helperCommand("codex", folder);

    if (codex === undefined) {
        return Promise.resolve(false);
    }

    return new Promise((done) => {
        let child: ChildProcess;

        try {
            // The message joined to its option, so that one that begins with a dash is never read as another.
            child = spawn(codex.command, [...codex.args, "queue", "--thread", thread, `--message=${message}`], { detached: ownGroup, windowsHide: true, cwd: tmpdir(), env: helperEnvironment("codex"), stdio: "ignore" });
        } catch {
            done(false);
            return;
        }

        // Out of time, Codex ends gently first (T-301).
        const ending = endingOf(child);
        const timer = setTimeout(() => void stopGently(ending), queueWait).unref();
        child.on("error", () => done(false));
        child.on("exit", (code) => {
            clearTimeout(timer);
            done(code === 0);
        });
    });
}

/**
 * The file a package's bin names for a program, in a node_modules folder; undefined where it is not there, or is still the stub its package leaves in place
 * of the program until its own setup ran.
 */
function packageBin(name: AppName, modules: string): string | undefined
{
    const packageFolder = join(modules, ...packages[name].split("/"));

    try {
        const bin = (JSON.parse(readFileSync(join(packageFolder, "package.json"), "utf8")) as { bin?: string | Record<string, string>; }).bin;
        const relative = typeof bin === "string" ? bin : bin?.[name];
        const file = relative === undefined ? undefined : join(packageFolder, relative);
        return file !== undefined && existsSync(file) && !isProgramStub(file) ? file : undefined;
    } catch {
        return undefined;
    }
}

/**
 * An installation or an update, one at a time in this process and on this computer: two windows of the engine, a table and the launcher, may ask for one in
 * the same folder, which npm cannot share. `app`, what is at work, is written beside the mark for the other windows to name.
 */
function alone(folder: string, app: AppWork, work: () => Promise<HelperFailure | undefined>): Promise<HelperFailure | undefined>
{
    const mark = markFile(folder, "install");

    works++;
    const turn = lastWork.then(async () => {
        if (!claimMark(mark)) {
            const there = appAtWork(folder);
            return there === undefined ? installElsewhere : workElsewhere(there);
        }

        try {
            writeFileSync(workFile(folder), JSON.stringify(app));
            return await work();
        } finally {
            releaseMark(mark);
        }
    }).finally(() => works--);
    lastWork = turn.catch(() => undefined);
    return turn;
}

/** The app being installed or updated, while the mark of it is held; undefined where it was not said, as by an engine from before. */
function appAtWork(folder: string): AppWork | undefined
{
    try {
        return JSON.parse(readFileSync(workFile(folder), "utf8")) as AppWork;
    } catch {
        return undefined;
    }
}

/** The file that says which app the installation or update under way is of. */
function workFile(folder: string): string
{
    return `${markFile(folder, "install")}.app`;
}

/** The file of a mark of work done alone in the engine's folder, as a sign-in or an installation. */
function markFile(folder: string, work: string): string
{
    return join(folder, "marks", work);
}

/** Installs a program in the engine's folder with npm, never globally (D-425): undefined once it answers there, else why not. */
async function installHelper(name: AppName, folder: string): Promise<HelperFailure | undefined>
{
    const ran = await npmInstall(packages[name], folder);
    const line = installedLine(name, folder);

    if (ran.code === 0 && line !== undefined && await answersLater(name, line)) {
        return undefined;
    }

    const said = lastSaid(ran.errors);
    return said === undefined ? npmStopped(name) : npmSaid(said);
}

/**
 * The newest of a package put in a folder with npm, or in the global folder whose prefix it is; its own setup run by the engine, as npm 12 runs none unasked
 * and refuses to be asked for a folder of its own.
 */
async function npmInstall(packageName: string, folder: string, globally = false): Promise<{ code: number | null; errors: string; }>
{
    const installed = await runStep(`npm install ${globally ? "-g " : ""}--prefix "${folder}" ${packageName}@latest --ignore-scripts --no-audit --no-fund --loglevel=error`, tmpdir());
    const modules = globally && process.platform !== "win32" ? join(folder, "lib", "node_modules") : join(folder, "node_modules");
    return installed.code === 0 ? packageSetUp(join(modules, ...packageName.split("/"))) : installed;
}

/**
 * Updates a host's program by the way it was installed: with npm in the folder npm put it in, else by its own command; the engine installs no program anew.
 * Done only once the program says a newer version than before, whatever the command said of itself.
 */
async function updateProgram(host: HostId, program: AppProgram, way: UpdateWay): Promise<HelperFailure | undefined>
{
    const name = hosts[host].name;
    const environment = appEnvironment(host);
    const before = await programVersion(program, environment);
    const packageName = packageOf(host);
    const ran = way.npm !== undefined && packageName !== undefined
        ? await npmInstall(packageName, way.npm.folder, way.npm.globally)
        : await runProgram(program, [updateArguments[host]], { ...environment, CODEX_NON_INTERACTIVE: "1" }, updateWait);
    const after = await programVersion(program, environment);

    if (after !== undefined && (before === undefined || isNewerVersion(after, before))) {
        return undefined;
    }

    // On Windows a file another program holds is refused as EPERM.
    if (/\bEBUSY\b/.test(ran.errors) || (process.platform === "win32" && /\bEPERM\b/.test(ran.errors))) {
        return updateFailure("update-in-use", `a file of ${name} is in use: close the other programs that use ${name}, then try again`, { host: name });
    }

    const said = lastSaid(ran.errors);

    if (ran.code === 0 && after !== undefined) {
        return updateFailure("update-unchanged", `the update ended, and ${name} is still at version ${after}`, { host: name, version: after });
    }

    return said === undefined ? updateStopped(host) : updateFailure("update-said", `it said: ${said}`, { why: said });
}

/** How a host's program on this computer is updated, the engine's own folder in `folder`. */
function wayOf(host: HostId, program: AppProgram, folder: string, environment: NodeJS.ProcessEnv): UpdateWay
{
    return updateWay(host, program, { packageName: packageOf(host), folder, environment });
}

/**
 * An update in a process of its own, which goes on to its end, its marks with it, where this one ends first: cut short, a program stays half replaced, or
 * without the setup its package asks for (T-667). Why it failed as that process says it, else undefined.
 */
function updateApart(host: HostId, program: AppProgram, folder: string, environment: NodeJS.ProcessEnv): Promise<HelperFailure | undefined>
{
    return new Promise((done, failed) => {
        const words = engineArguments(updateArgument, host, folder, program.command, ...program.args);
        const child = spawn(process.execPath, words, { cwd: tmpdir(), env: environment, detached: true, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
        let said = "";
        child.stdout.setEncoding("utf8");
        child.stdout.on("data", (chunk: string) => (said += chunk));
        child.on("error", failed);
        child.on("close", () => {
            try {
                done((JSON.parse(said) as { failed?: HelperFailure; }).failed);
            } catch {
                done(updateStopped(host));
            }
        });

        if (child.pid !== undefined) {
            updateMarks(folder, host).forEach((mark) => passMark(mark, child.pid as number));
        }

        // Not among the programs the end of this process waits for.
        child.unref();
    });
}

/**
 * `rpg --update-app <host> <folder> <command> <arguments…>`: the update updateApart starts, its answer on stdout, where whoever started it may be gone, and
 * in a file beside its marks for every other window of the engine, written before the marks go (T-685).
 */
export async function updateAppHere(host: string, folder: string, command: string, args: string[]): Promise<void>
{
    const known = hostIds.find((one) => one === host);

    if (known === undefined) {
        throw new Error(`rpg ${updateArgument} does not know the host ${host}: give one of ${hostIds.join(", ")}.`);
    }

    const program = { command, args };
    updateMarks(folder, known).forEach(proveAlive);
    process.stdout.on("error", () => undefined);

    try {
        const failed = await updateProgram(known, program, wayOf(known, program, folder, process.env));
        process.stdout.write(JSON.stringify({ failed }));
        writeFileSync(endingFile(folder, known), JSON.stringify({ failed }));
    } finally {
        updateMarks(folder, known).forEach(releaseMark);
    }
}

/** How the last update of a host's program ended, as its own process wrote it: why it failed, as one that wrote nothing was stopped; undefined once done. */
function updateEnding(folder: string, host: HostId): HelperFailure | undefined
{
    try {
        return (JSON.parse(readFileSync(endingFile(folder, host), "utf8")) as { failed?: HelperFailure; }).failed;
    } catch {
        return updateStopped(host);
    }
}

/** The file that says how the last update of a host's program ended. */
function endingFile(folder: string, host: HostId): string
{
    return `${markFile(folder, `update-${host}`)}.ended`;
}

/** An update cut short before it said how it went. */
function updateStopped(host: HostId): HelperFailure
{
    const name = hosts[host].name;
    return updateFailure("update-stopped", `the update of ${name} stopped before the end`, { host: name });
}

/** The marks an update holds: its program's, which no window opens a chat with meanwhile, and the one of all installations. */
function updateMarks(folder: string, host: HostId): string[]
{
    return [markFile(folder, `update-${host}`), markFile(folder, "install")];
}

/** The npm package of a host's program; undefined for one npm does not have. */
function packageOf(host: HostId): string | undefined
{
    const name = hostApp[host];
    return name === undefined ? undefined : packages[name];
}

/** The environment a host's program says its version in, or updates itself; Antigravity's looks for no update on its own meanwhile. */
function appEnvironment(host: HostId): NodeJS.ProcessEnv
{
    const name = hostApp[host];
    return name === undefined ? { ...process.env, AGY_CLI_DISABLE_AUTO_UPDATE: "1" } : helperEnvironment(name);
}

/**
 * Runs the setup a package names in its `postinstall`, in its folder, as npm would: what puts Claude Code's and OpenCode's program in place of their stub;
 * nothing, and done, for a package without one. Exported for its tests.
 */
export async function packageSetUp(packageFolder: string): Promise<{ code: number | null; errors: string; }>
{
    try {
        const script = (JSON.parse(readFileSync(join(packageFolder, "package.json"), "utf8")) as { scripts?: Record<string, unknown>; }).scripts?.postinstall;
        return typeof script === "string" && script.trim() !== "" ? await runStep(script, packageFolder) : { code: 0, errors: "" };
    } catch (error) {
        return { code: null, errors: error instanceof Error ? error.message : String(error) };
    }
}

/** A line of an installation, in the shell: its exit code, and what it said on its errors; stopped, with all it started, after five minutes. */
function runStep(line: string, cwd: string): Promise<{ code: number | null; errors: string; }>
{
    return new Promise((done) => {
        const child = spawn(line, { shell: true, detached: ownGroup, windowsHide: true, cwd, env: { ...process.env, NoDefaultCurrentDirectoryInExePath: "1" }, stdio: ["ignore", "ignore", "pipe"] });
        let errors = "";
        const timer = setTimeout(() => stopTree(child.pid), installWait);
        child.stderr.setEncoding("utf8");
        child.stderr.on("data", (chunk: string) => (errors += chunk));
        child.on("error", () => undefined);
        child.on("close", (code) => {
            clearTimeout(timer);
            done({ code, errors });
        });
    });
}

/** How a program stood when last asked, kept: one come ready, however the player signed in, has the makers of pictures ask again. */
function noteState(name: HelperName, state: HelperState): HelperState
{
    if (state === "ready" && states.get(name) !== "ready") {
        changes++;
    }

    states.set(name, state);
    return state;
}

/** What a program is asked for its status. */
function statusArguments(name: HelperName): string
{
    return name === "codex" ? "login status" : "auth status";
}

/**
 * How a program stands as its status says it, Codex in words and Claude Code in JSON; undefined where it says nothing: it did not end in time or could not
 * start, or its words are none of these. Signed out only where the program says so.
 */
function statusSaid(name: HelperName, status: { ended: boolean; stdout: string; stderr: string; }): HelperState | undefined
{
    if (!status.ended) {
        return undefined;
    }

    if (name === "codex") {
        const said = `${status.stdout}${status.stderr}`;
        return /not logged in/i.test(said) ? "logged out" : !/logged in/i.test(said) ? undefined : /chatgpt/i.test(said) ? "ready" : "api key";
    }

    try {
        const json = JSON.parse(status.stdout) as { loggedIn?: unknown; authMethod?: unknown; };
        return typeof json.loggedIn !== "boolean" ? undefined : !json.loggedIn ? "logged out" : json.authMethod === "claude.ai" ? "ready" : "api key";
    } catch {
        return undefined;
    }
}

/** Whether a folder of the environment's PATH holds a program by this name, as the shell finds it: on Windows with one of the extensions it runs. */
function onPath(name: HelperName, environment: NodeJS.ProcessEnv): boolean
{
    const variable = (wanted: string): string => Object.entries(environment).find(([key]) => key.toUpperCase() === wanted)?.[1] ?? "";
    const windows = process.platform === "win32";
    const endings = windows ? (variable("PATHEXT") || ".COM;.EXE;.BAT;.CMD").split(";").filter((ending) => ending !== "") : [""];

    return variable("PATH").split(delimiter).filter((folder) => folder !== "").some((folder) => endings.some((ending) => isProgram(join(folder, `${name}${ending}`), windows)));
}

/** Whether a file is there and, off Windows, may run. */
function isProgram(file: string, windows: boolean): boolean
{
    try {
        if (!statSync(file).isFile()) {
            return false;
        }

        if (!windows) {
            accessSync(file, constants.X_OK);
        }

        return true;
    } catch {
        return false;
    }
}

/** Whether a program answers through a line, its version given in a moment, without holding the process. */
async function answersLater(name: AppName, line: string): Promise<boolean>
{
    const ran = await runLine(name, `${line} --version`, statusWait);
    return ran.ended && ran.code === 0;
}

/**
 * A line run in the shell, in a program of its own, as the programs' status is asked: what it said, its exit code, and whether it ended within `wait`; at
 * `wait` it is stopped and told at once, whatever it started that still holds its output.
 */
function runLine(name: AppName, line: string, wait: number): Promise<{ ended: boolean; code: number | null; stdout: string; stderr: string; }>
{
    return new Promise((done) => {
        let stdout = "";
        let stderr = "";
        let told = false;
        let child: ChildProcess;

        try {
            child = spawn(line, { shell: true, detached: ownGroup, windowsHide: true, cwd: tmpdir(), env: helperEnvironment(name), stdio: ["ignore", "pipe", "pipe"] });
        } catch {
            done({ ended: false, code: null, stdout, stderr });
            return;
        }

        const tell = (ended: boolean, code: number | null): void => {
            if (!told) {
                told = true;
                clearTimeout(timer);
                done({ ended, code, stdout, stderr });
            }
        };

        // Out of time, told at once; the program ends gently first, as one at work on the player's sign-in (T-301).
        const ending = endingOf(child);
        const timer = setTimeout(() => {
            void stopGently(ending);
            tell(false, null);
        }, wait);
        child.stdout?.setEncoding("utf8");
        child.stderr?.setEncoding("utf8");
        child.stdout?.on("data", (chunk: string) => (stdout += chunk));
        child.stderr?.on("data", (chunk: string) => (stderr += chunk));
        child.on("error", () => tell(false, null));
        whenEnded(child, (code) => tell(true, code));
    });
}
