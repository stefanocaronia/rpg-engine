// What the engine keeps of Codex's chats, for the fence of Codex's character agent (T-256): when rpg trusted each key of the fence in Codex's settings, as
// Codex reads that trust only as a chat starts; and which chats of a campaign run without the fence, each by its server's process, while they live.
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readDataFile, writeDataFile } from "../core/data-file.ts";
import { pathKey } from "../core/paths.ts";
import { isAlive } from "../core/process-mark.ts";

/** When rpg last trusted a key of Codex's hooks, as milliseconds; undefined where it never did, as for a trust the player gave in Codex. */
export function trustedAt(home: string, key: string): number | undefined
{
    const noted = readDataFile(trustFile(home));
    const at = typeof noted === "object" && noted !== null ? (noted as Record<string, unknown>)[key] : undefined;
    return typeof at === "number" ? at : undefined;
}

/** Notes that rpg trusted these keys of Codex's hooks at `now`. */
export function noteTrusted(home: string, keys: string[], now: number): void
{
    if (keys.length > 0) {
        const noted = readDataFile(trustFile(home));
        const before = typeof noted === "object" && noted !== null ? noted as Record<string, unknown> : {};
        writeDataFile(trustFile(home), { ...before, ...Object.fromEntries(keys.map((key) => [key, now])) });
    }
}

/**
 * Notes that this process serves a chat of the campaign that runs without the fence, until the chat leaves or the process ends: the mark is renewed while the
 * process lives, which takes `role` away again at each renewal, and one not renewed counts no longer, as of a process Codex ended from outside whose number
 * Windows gives another.
 */
export function holdUnfenced(home: string, root: string, role: string): void
{
    const folder = unfencedFolder(home);
    mkdirSync(folder, { recursive: true });
    dropEnded(folder);
    const mark = ownMark(home, root);
    writeFileSync(mark, String(process.pid));

    if (!held.has(mark)) {
        held.add(mark);
        process.once("exit", () => rmSync(mark, { force: true }));
        const renewal = setInterval(() => renew(mark, role, () => clearInterval(renewal)), renewEvery);
        renewal.unref();
    }
}

/** Takes this process's mark of the campaign away, as its chat without the fence leaves a table that goes on. */
export function releaseUnfenced(home: string, root: string): void
{
    const mark = ownMark(home, root);
    held.delete(mark);
    rmSync(mark, { force: true });
}

/** Whether a chat of the campaign that runs without the fence is still open: a process that noted one still lives. */
export function unfencedChatOpen(home: string, root: string): boolean
{
    const prefix = `${campaignMark(root)}.`;

    try {
        const folder = unfencedFolder(home);
        dropEnded(folder);
        return readdirSync(folder).some((name) => name.startsWith(prefix) && live(folder, name));
    } catch {
        return false;
    }
}

// How often a process renews its marks, and how long one not renewed counts: room for a computer that slept, whose process renews them as it wakes.
const renewEvery = 2 * 60 * 1000;
const lastsFor = 10 * 60 * 1000;

// The marks this process holds, each renewed while it lives and taken away as it ends.
const held = new Set<string>();

function renew(mark: string, role: string, stop: () => void): void
{
    if (!held.has(mark)) {
        stop();
        return;
    }

    try {
        // Written again, not touched: one another process cleaned away, as after a long sleep, comes back.
        writeFileSync(mark, String(process.pid));
        rmSync(role, { force: true });
    } catch {
        // The next renewal tries again.
    }
}

// A mark of a process that lives and renewed it lately.
function live(folder: string, name: string): boolean
{
    const stats = statSync(join(folder, name), { throwIfNoEntry: false });
    return stats !== undefined && Date.now() - stats.mtimeMs < lastsFor && isAlive(Number(name.split(".")[1]));
}

// The marks of processes that ended, or no longer renewed, go, so that a number Windows gives again to another process finds none.
function dropEnded(folder: string): void
{
    for (const name of readdirSync(folder).filter((one) => !live(folder, one))) {
        rmSync(join(folder, name), { force: true });
    }
}

function ownMark(home: string, root: string): string
{
    return join(unfencedFolder(home), `${campaignMark(root)}.${process.pid}`);
}

function trustFile(home: string): string
{
    return join(home, "codex", "trusted.json");
}

function unfencedFolder(home: string): string
{
    return join(home, "codex", "unfenced");
}

// A campaign's folder as a short name, the same however the folder is written.
function campaignMark(root: string): string
{
    return createHash("sha256").update(pathKey(root)).digest("hex").slice(0, 16);
}
