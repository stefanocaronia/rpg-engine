// The campaigns being made, kept in the engine's data folder while they are: each is made whole or not at all, and one a launcher that ended midway left
// behind, or could not take away, goes with the next, as its folder holds nothing of the player's yet.
import { join } from "node:path";
import { readDataFile, removeDataFile, writeDataFile } from "../../core/data-file.ts";
import { logFileName, readLog } from "../../core/log.ts";
import { objectOf } from "../../core/objects.ts";
import { samePath } from "../../core/paths.ts";
import { isRunning } from "../../core/process.ts";
import { files, FileStore, withFiles } from "../../core/store.ts";

/** A campaign being made: its folder and the process that makes it; `kept` where the folder was there before, which stays; `undone` once it is being taken away. */
interface Unfinished
{
    root: string;
    pid: number;
    kept?: true;
    undone?: true;
}

// The lines of the log of a campaign just made: any other says someone played it or wrote in it since.
const madeLines = new Set(["campaign-created", "config-changed", "package-installed", "adventure-installed"]);

// What making a campaign puts at the top of its folder: anything else in a folder that was there before is the player's.
const madeNames = new Set([
    ...[".agents", ".claude", ".codex", ".gitignore", ".mcp.json", ".opencode", "AGENTS.md", "CLAUDE.md", "opencode.json"],
    ...[".adventure-install.yaml", "campaign.yaml", "cards.yaml", "decks", "extensions", "images", "inbox", "layers", logFileName, "rules", "sessions", "state.yaml", "world"],
]);

/** Says that the campaign of this folder is being made by this process; `kept`, where the folder was there before, which stays if it is not made. */
export function beginUnfinished(home: string, root: string, kept = false): void
{
    write(home, [...others(home, root), { root, pid: process.pid, ...(kept ? { kept } : {}) }]);
}

/** Says that it is made, or never was. */
export function endUnfinished(home: string, root: string): void
{
    write(home, others(home, root));
}

/** Whether the campaign of this folder is still being made, or was left halfway: the list leaves it out. */
export function isUnfinished(home: string, root: string): boolean
{
    return read(home).some((one) => samePath(one.root, root));
}

/** Takes away the campaign of this folder, which could not be made; what the disk keeps throws, and goes with the next launcher. */
export function undoUnfinished(home: string, root: string): void
{
    const begun = read(home).find((one) => samePath(one.root, root));

    if (begun !== undefined) {
        write(home, [...others(home, root), { ...begun, undone: true }]);
        takeAway(begun);
        endUnfinished(home, root);
    }
}

/** Takes away the campaigns a launcher that is gone left halfway; one written in since stays, and is the player's as any other. What the disk keeps throws, the others gone. */
export function removeUnfinished(home: string): void
{
    const failed: unknown[] = [];

    for (const one of read(home).filter((left) => left.pid === process.pid || !isRunning(left.pid))) {
        try {
            if (isAsMade(one)) {
                takeAway(one);
            }

            endUnfinished(home, one.root);
        } catch (error) {
            failed.push(error);
        }
    }

    if (failed.length > 0) {
        throw failed[0];
    }
}

/** Takes a campaign's folder away with all it holds; from one that was there before, only what making the campaign put in it. */
function takeAway({ root, kept }: Unfinished): void
{
    withFiles(new FileStore(), () => {
        if (kept === true) {
            files().entries(root).filter((entry) => madeNames.has(entry.name)).forEach((entry) => files().removeFolder(join(root, entry.name)));
        } else {
            files().removeFolder(root);
        }
    });
}

/** Whether a campaign's folder holds only what making it wrote, by its log; with none, stopped before its first line or while it was taken away, whether its world is still empty. */
function isAsMade({ root, undone }: Unfinished): boolean
{
    return withFiles(new FileStore(), () => {
        try {
            const log = readLog(root);
            return files().exists(join(root, logFileName)) ? log.length > 0 && log.every((entry) => madeLines.has(entry.type)) : undone === true || files().files(join(root, "world"), () => true).length === 0;
        } catch {
            return false;
        }
    });
}

/** Those kept, but the one of this folder. */
function others(home: string, root: string): Unfinished[]
{
    return read(home).filter((one) => !samePath(one.root, root));
}

function read(home: string): Unfinished[]
{
    const { campaigns } = objectOf(readDataFile(unfinishedFile(home)));
    return (Array.isArray(campaigns) ? campaigns : []).map(objectOf).flatMap(({ root, pid, kept, undone }) =>
        typeof root === "string" && root !== "" && typeof pid === "number" ? [{ root, pid, ...(kept === true ? { kept } : {}), ...(undone === true ? { undone } : {}) }] : []
    );
}

function write(home: string, campaigns: Unfinished[]): void
{
    if (campaigns.length === 0) {
        removeDataFile(unfinishedFile(home));
    } else {
        writeDataFile(unfinishedFile(home), { campaigns });
    }
}

function unfinishedFile(home: string): string
{
    return join(home, "unfinished.json");
}
