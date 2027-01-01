// The trials of an adventure being written (D-628, D-638): each in .trials/<number>/ of the adventure's folder, with how it stands, its dialogue and a copy of
// the log of the campaign it was played in; one at a time on a computer, which the mark of the folder of this computer's trials keeps while a trial is
// reserved. Another process plays a trial, so its files are read and written here, never through the campaign's store.
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative } from "node:path";
import { parse, stringify } from "yaml";
import { claimMark, isWriterAlive, releaseMark } from "../core/process-mark.ts";

/** The folder of an adventure where its trials are kept, apart from its world: never exported, never in its repository. */
export const trialsFolderName = ".trials";

/** The most turns of the player a trial plays (D-638 (3)). */
export const mostTurns = 15;

/** An AI app and its model, as a trial's master or player plays with them. */
export interface TrialSide
{
    host: string;
    model: string;
    effort?: string;
}

/** How a trial ended: the master closed the part, the player's turns ran out, someone stopped it, or something failed. */
export type TrialEnd = "closed" | "turns" | "stopped" | "failed";

/** How a trial stands: making its copy, being played, or done. */
export interface TrialState
{
    number: number;
    /** The part of the adventure tried, in the author's words, and the page it starts at. */
    part: string;
    at: string;
    /** The party's strength the master makes, in words. */
    party: string;
    master: TrialSide;
    player: TrialSide;
    /** The folder of the campaign it is played in. */
    copy: string;
    phase: "copy" | "play" | "done";
    /** The player's turns played so far. */
    turn: number;
    started: string;
    /** The process that makes or plays it now. */
    pid?: number;
    ended?: string;
    end?: TrialEnd;
    /** Why it failed or stopped, in the words of what failed; with a code and its values where the page may say it in its language. */
    why?: string;
    code?: string;
    values?: Record<string, string>;
}

/** A trial's folder and how it stands. */
export interface Trial
{
    folder: string;
    state: TrialState;
}

/** Starts a trial's folder, numbered after the adventure's last one, with how it stands. */
export function newTrial(root: string, state: Omit<TrialState, "number">): Trial
{
    const trials = join(root, trialsFolderName);
    mkdirSync(trials, { recursive: true });
    // Out of any repository the adventure's folder is, whatever its .gitignore says.
    writeFileSync(join(trials, ".gitignore"), "*\n");
    const number = Math.max(0, ...trialNumbers(root)) + 1;
    const folder = join(trials, String(number));
    mkdirSync(folder);
    const made = { ...state, number };
    writeTrial(folder, made);
    return { folder, state: made };
}

/** The adventure's last trial, if any. */
export function lastTrial(root: string): Trial | undefined
{
    const number = Math.max(0, ...trialNumbers(root));
    const folder = join(root, trialsFolderName, String(number));
    const state = number === 0 ? undefined : readTrial(folder);
    return state === undefined ? undefined : { folder, state };
}

/** How a trial stands; undefined where its state.yaml is missing or does not read. */
export function readTrial(folder: string): TrialState | undefined
{
    try {
        const state = parse(readFileSync(stateFile(folder), "utf8")) as TrialState | null;
        return typeof state?.number === "number" && typeof state.phase === "string" && typeof state.turn === "number" ? state : undefined;
    } catch {
        return undefined;
    }
}

/** Writes how a trial stands; never once its folder is gone. */
export function writeTrial(folder: string, state: TrialState): void
{
    if (existsSync(folder)) {
        writeFileSync(stateFile(folder), stringify(state));
    }
}

/** Whether a trial is still made or played: not done, and its process alive. */
export function trialAlive({ folder, state }: Trial): boolean
{
    return state.phase !== "done" && state.pid !== undefined && isWriterAlive(stateFile(folder), state.pid);
}

/** The file that says how a trial stands, which names the process that plays it. */
export function stateFile(folder: string): string
{
    return join(folder, "state.yaml");
}

/** The file of a trial's dialogue, master and player by turn. */
export function transcriptFile(folder: string): string
{
    return join(folder, "transcript.md");
}

/** The copy of the log of the campaign a trial was played in. */
export function trialLogFile(folder: string): string
{
    return join(folder, "log.jsonl");
}

/** Adds a block to the trial's dialogue. */
export function addToTranscript(folder: string, block: string): void
{
    appendFileSync(transcriptFile(folder), `${block.trim()}\n\n`);
}

/** Keeps a copy of the log of the campaign the trial is played in, as it is now; nothing where it has none. */
export function keepTrialLog(folder: string, log: string): void
{
    if (existsSync(log)) {
        copyFileSync(log, trialLogFile(folder));
    }
}

/** Asks the process that plays a trial to stop it, between two steps of its own. */
export function askToStop(folder: string): void
{
    writeFileSync(join(folder, "stop"), "");
}

/** Whether someone asked to stop the trial. */
export function stopAsked(folder: string): boolean
{
    return existsSync(join(folder, "stop"));
}

/**
 * Reserves this computer's one trial for this process (D-638 (1)) and runs `reserve` while it holds the mark, then lets it go: false, and nothing run, while
 * another process holds it. `reserve` writes the trial it starts where runningTrial finds it.
 */
export function reserveTrial<T>(trials: string, reserve: () => T): { done: T; } | false
{
    const mark = join(trials, "marks", "trial");

    if (!claimMark(mark)) {
        return false;
    }

    try {
        return { done: reserve() };
    } finally {
        releaseMark(mark);
    }
}

/** Notes the trial this computer plays now, for the next one to find it. */
export function noteRunning(trials: string, folder: string): void
{
    mkdirSync(trials, { recursive: true });
    writeFileSync(join(trials, "running.yaml"), stringify({ folder }));
}

/** The trial this computer makes or plays now, any adventure's; undefined where none is. */
export function runningTrial(trials: string): Trial | undefined
{
    try {
        const { folder } = parse(readFileSync(join(trials, "running.yaml"), "utf8")) as { folder?: unknown; };
        const state = typeof folder === "string" ? readTrial(folder) : undefined;
        return typeof folder === "string" && state !== undefined && trialAlive({ folder, state }) ? { folder, state } : undefined;
    } catch {
        return undefined;
    }
}

/** The folder of the copy an adventure's trials are played in, in this computer's folder of trials, by the adventure's title. */
export function copyFolder(trials: string, title: string): string
{
    const name = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").replace(/[. ]+$/, "").trim();
    return join(trials, name === "" ? "adventure" : name);
}

/** Takes away an old copy, to make it again from the start: only a folder inside this computer's folder of trials. */
export function clearCopy(trials: string, copy: string): void
{
    const inside = relative(trials, copy);

    if (inside === "" || inside.startsWith("..") || isAbsolute(inside)) {
        throw new Error(`${copy} is not a copy of a trial in ${trials}: nothing was removed.`);
    }

    rmSync(copy, { recursive: true, force: true });
}

// The numbers of the adventure's trials.
function trialNumbers(root: string): number[]
{
    const trials = join(root, trialsFolderName);
    return existsSync(trials) ? readdirSync(trials, { withFileTypes: true }).filter((entry) => entry.isDirectory() && /^\d+$/.test(entry.name)).map((entry) => Number(entry.name)) : [];
}
