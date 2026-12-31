// The version of an AI host's program on this computer, the newest its maker publishes, and how it is updated: by the way it was installed, read from
// where its file is. Nothing here changes the computer: programs.ts runs the update.
import { spawn } from "node:child_process";
import { accessSync, constants, readFileSync, realpathSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { AppProgram } from "../core/context.ts";
import type { HostId } from "../core/hosts.ts";
import { latestOnNpm } from "../core/npm-registry.ts";
import { stopTree } from "../core/process.ts";

/**
 * Why an update failed or did not start, beside the words, for a page to say it in its own language: `elsewhere`, another window of the engine installs or
 * updates a program, and nothing failed; with `update-said` what the program or npm said last, and with `update-failed` any other words, are the value `why`.
 */
export type UpdateCode = "elsewhere" | "update-in-use" | "update-unchanged" | "update-stopped" | "update-said" | "update-failed";

/** How a program is updated: by the engine, with npm in the folder it put it in or by the program's own command; by its desktop app; or by hand. */
export interface UpdateWay
{
    by: "engine" | "app" | "hand";
    npm?: { folder: string; globally: boolean; };
    /** By hand, the command to run, where it is known. */
    command?: string;
    /** The player follows the maker's stable versions, some days behind the newest. */
    stable?: true;
}

/** The word that makes each host's program update itself, tried on Windows with all but Codex's, which was read in its help alone (31 December 2026). */
export const updateArguments: Record<HostId, string> = { claudeCode: "update", codex: "update", antigravity: "update", openCode: "upgrade" };

// Where each maker's own installer puts its program, whose own command updates it there.
const ownPlaces: Record<HostId, RegExp> = {
    claudeCode: /\/\.local\/(share\/claude\/versions|bin)\//,
    codex: /\/packages\/standalone\//,
    antigravity: /\/agy\/bin\/|\/\.local\/bin\//,
    openCode: /\/\.opencode\/bin\//,
};

// The hosts whose player may follow stable versions, and how their choice is read; and Homebrew's cask that follows them.
const stableChosen: Partial<Record<HostId, (environment: NodeJS.ProcessEnv) => boolean>> = { claudeCode: followsStable };
const stableCask = /^claude-code$/;

// The folders of the desktop apps of Claude and OpenCode, which update the program inside them by themselves.
const inApp = /\/claude\/claude-code\/|\/ai\.opencode\.desktop\//;

// Antigravity's releases, as its site publishes them.
const antigravityReleases = "https://antigravity.google/api/releases.json";

// How long a program may take to say its version, and a maker's site its newest; how long the newest stands, and how long none does where the site was not
// reached.
const versionWait = 15_000;
const newestWait = 20_000;
const newestHolds = 24 * 60 * 60 * 1000;
const failedHolds = 60 * 60 * 1000;

/**
 * How a host's program is updated, from where its file is, links followed: `packageName`, its npm package, and `folder`, the engine's own. A folder of npm the
 * player may not write is updated by hand, and so is a program put there by another manager of packages, or in a place not known.
 */
export function updateWay(host: HostId, program: AppProgram, places: { packageName: string | undefined; folder: string; environment: NodeJS.ProcessEnv; }): UpdateWay
{
    const file = realFile(program.args[0] ?? program.command);
    const path = file.toLowerCase();
    // Homebrew's stable cask and Claude Code's stable channel: the newest of the others is never offered there.
    const cask = /\/(?:caskroom|cellar)\/([^/]+)\//i.exec(file)?.[1];

    if (cask !== undefined) {
        return { by: "hand", command: `brew upgrade ${cask}`, ...(stableCask.test(cask) ? { stable: true } : {}) };
    }

    const winget = /\/winget\/packages\/([^/_]+)_/i.exec(file)?.[1];

    if (winget !== undefined) {
        return { by: "hand", command: `winget upgrade ${winget}` };
    }

    if (inApp.test(path)) {
        return { by: "app" };
    }

    const modules = places.packageName === undefined ? -1 : path.lastIndexOf(`/node_modules/${places.packageName}/`);

    if (modules >= 0) {
        return npmWay(file.slice(0, modules), places.packageName as string, places.folder);
    }

    return ownPlaces[host].test(path) ? { by: "engine", ...(stableChosen[host]?.(places.environment) === true ? { stable: true } : {}) } : { by: "hand" };
}

/** How a program in a node_modules of `above` is updated: by npm in the engine's folder or in a global one; by hand where another manager put it. */
function npmWay(above: string, packageName: string, folder: string): UpdateWay
{
    if (above.toLowerCase() === realFile(folder).toLowerCase()) {
        return { by: "engine", npm: { folder: above, globally: false } };
    }

    if (/\/\.?pnpm\//i.test(above)) {
        return { by: "hand", command: `pnpm add -g ${packageName}@latest` };
    }

    if (/\/\.bun\//i.test(above)) {
        return { by: "hand", command: `bun add -g ${packageName}@latest` };
    }

    if (/\/\.?(yarn|volta)\//i.test(above)) {
        return { by: "hand" };
    }

    // npm's global folder: the prefix itself on Windows, its lib elsewhere; any other node_modules is a project's.
    const prefix = process.platform === "win32" ? above : /^(.*)\/lib$/.exec(above)?.[1];
    return prefix === undefined ? { by: "hand" } : isWritable(`${above}/node_modules`) ? { by: "engine", npm: { folder: prefix, globally: true } } : { by: "hand", command: `npm install -g ${packageName}@latest` };
}

/** The newest version of a host's program as its maker publishes it, kept for a day: undefined, and no error, where it cannot be known, as with no network. */
export function newestKeeper(now: () => number = Date.now): (host: HostId, packageName: string | undefined, stable: boolean) => Promise<string | undefined>
{
    const kept = new Map<string, { until: number; version: string | undefined; }>();

    return async (host, packageName, stable) => {
        const key = `${host} ${stable}`;
        const known = kept.get(key);

        if (known !== undefined && now() < known.until) {
            return known.version;
        }

        const version = packageName === undefined ? await newestAntigravity() : versionIn((await latestOnNpm(packageName, stable ? "stable" : "latest")).version);
        kept.set(key, { version, until: now() + (version === undefined ? failedHolds : newestHolds) });
        return version;
    };
}

/** The version a program says it is; undefined where it does not. */
export async function programVersion(program: AppProgram, environment: NodeJS.ProcessEnv): Promise<string | undefined>
{
    const ran = await runProgram(program, ["--version"], environment, versionWait);
    return ran.code === 0 ? versionIn(ran.said) : undefined;
}

/** A program run with no shell, outside any campaign: its exit code, what it said and what it said on its errors or, with none, at all; stopped after `wait`. */
export function runProgram(program: AppProgram, args: string[], environment: NodeJS.ProcessEnv, wait: number): Promise<{ code: number | null; said: string; errors: string; }>
{
    return new Promise((done) => {
        const child = spawn(program.command, [...program.args, ...args], { cwd: tmpdir(), env: environment, detached: process.platform !== "win32", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
        let said = "";
        let errors = "";
        const timer = setTimeout(() => stopTree(child.pid), wait);

        const end = (code: number | null): void => {
            clearTimeout(timer);
            done({ code, said, errors: errors.trim() === "" ? said : errors });
        };

        child.stdout.setEncoding("utf8");
        child.stderr.setEncoding("utf8");
        child.stdout.on("data", (chunk: string) => (said += chunk));
        child.stderr.on("data", (chunk: string) => (errors += chunk));
        child.on("error", (error) => {
            errors += error.message;
            end(null);
        });
        child.on("close", end);
    });
}

/** The last thing a program or npm said, as a line to quote: without a terminal's colors and movements, nor npm's pointer to its own log. */
export function lastSaid(text: string): string | undefined
{
    const plain = text.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "\n");
    return plain.split(/[\r\n]+/).map((line) => line.trim()).filter((line) => /[\p{L}\p{N}]/u.test(line) && !/complete log of this run/i.test(line)).at(-1);
}

/** The newest Antigravity for a terminal, from the releases its site publishes. */
async function newestAntigravity(): Promise<string | undefined>
{
    try {
        const answer = await fetch(antigravityReleases, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(newestWait) });
        const read = answer.ok ? await answer.json() as { latest?: { cli?: { version?: unknown; }; }; } : undefined;
        return versionIn(read?.latest?.cli?.version);
    } catch {
        return undefined;
    }
}

/** The first version in a text, as `2.1.358 (Claude Code)` or `opencode v2.7.0`. */
function versionIn(text: unknown): string | undefined
{
    return typeof text === "string" ? /\d+\.\d+\.\d+/.exec(text)?.[0] : undefined;
}

/** Whether the player's own settings have Claude Code follow its stable versions: its update moves to those alone. */
function followsStable(environment: NodeJS.ProcessEnv): boolean
{
    try {
        const settings = JSON.parse(readFileSync(join(environment.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "settings.json"), "utf8")) as { autoUpdatesChannel?: unknown; };
        return settings.autoUpdatesChannel === "stable";
    } catch {
        return false;
    }
}

/** Where a file really is, links followed, with forward slashes; as it was given where it is not there. */
function realFile(path: string): string
{
    try {
        return realpathSync(path).replaceAll("\\", "/");
    } catch {
        return path.replaceAll("\\", "/");
    }
}

/** Whether the player may write a folder. */
function isWritable(folder: string): boolean
{
    try {
        accessSync(folder, constants.W_OK);
        return true;
    } catch {
        return false;
    }
}
