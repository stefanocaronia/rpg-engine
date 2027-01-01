// The mark of the process that does a piece of work alone, as reading the library or running an import (LIB-3): one process takes it at a time, and a mark
// left by a process that is gone is taken over. The one place that says whether the process a file names by its number is still the one that wrote it.
import { closeSync, constants, linkSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeFileSync, writeSync } from "node:fs";
import { uptime } from "node:os";
import { dirname } from "node:path";
import { isRunning } from "./process.ts";

// A mark written this long before the computer started is of a process that is gone: the clock may move a little while it starts, in milliseconds.
const startSlack = 60_000;
// libuv's UV_FS_O_EXLOCK on Windows, which Node passes on and does not name: a file opened so is refused to every other opening until its process ends.
const heldAlone = 0x10000000;

// The proofs this process holds open, by the file they are for.
const proofs = new Map<string, number>();

/** Takes the mark for this process: true once it holds it, as it may already; false while another live process does. */
export function claimMark(file: string): boolean
{
    mkdirSync(dirname(file), { recursive: true });
    // The mark is written whole beside it, then linked in place at once: never seen empty, and only one process links it.
    const own = `${file}.${process.pid}`;
    writeFileSync(own, String(process.pid));

    try {
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                linkSync(own, file);
                proveAlive(file);
                return true;
            } catch (error) {
                if (!["EEXIST", "EPERM"].includes((error as NodeJS.ErrnoException).code ?? "")) {
                    throw error;
                }
            }

            const holder = markHolder(file);

            if (holder !== undefined) {
                return holder === process.pid;
            }

            // A mark left by a process that is gone, taken away once, and only while it is still that one: another process may have just put its own.
            dropStaleMark(file);
        }

        return false;
    } finally {
        rmSync(own, { force: true });
    }
}

/** The live process that holds the mark, this one included; undefined when none does. */
export function markHolder(file: string): number | undefined
{
    let holder: number;

    try {
        holder = Number(readFileSync(file, "utf8"));
    } catch {
        return undefined;
    }

    return isWriterAlive(file, holder) ? holder : undefined;
}

/**
 * Whether the process `pid`, which `file` names, still runs and is the one that wrote it: its number may be another program's once the computer started
 * again (T-686). A file from before the last start is of one that is gone; on Windows, whose fast start goes on counting the time from the start before, so
 * is one whose proof no one holds open any more. Where it left no proof, as an older version, its number is believed.
 */
export function isWriterAlive(file: string, pid: number): boolean
{
    return isRunning(pid) && !isBeforeStart(file) && (pid === process.pid || !isProofLeft(file, pid));
}

/**
 * Proves, as long as this process runs, that it is the one `file` names: a file beside it held open, which Windows lets go with the process however it ends.
 * Nothing elsewhere, where the time since the start is enough, nor where it cannot be held.
 */
export function proveAlive(file: string): void
{
    if (process.platform !== "win32" || proofs.has(file)) {
        return;
    }

    const proof = proofOf(file, process.pid);

    try {
        const held = openSync(proof, constants.O_CREAT | constants.O_RDWR | heldAlone);

        if (isProofLeft(file, process.pid)) {
            // A system that holds nothing would say of every process that it is gone: no proof is better.
            closeSync(held);
            rmSync(proof, { force: true });
        } else {
            proofs.set(file, held);
        }
    } catch {
        // Not held: the number alone is believed.
    }
}

/** Takes this process's proof for `file` away, as it lets it go. */
export function dropProof(file: string): void
{
    const held = proofs.get(file);

    if (held !== undefined) {
        proofs.delete(file);
        closeSync(held);
        rmSync(proofOf(file, process.pid), { force: true });
    }
}

function proofOf(file: string, pid: number): string
{
    return `${file}.${pid}.alive`;
}

/** Whether a process's proof is there and no one holds it: the process that made it is gone. */
function isProofLeft(file: string, pid: number): boolean
{
    if (process.platform !== "win32") {
        return false;
    }

    try {
        closeSync(openSync(proofOf(file, pid), "r"));
        return true;
    } catch {
        // Held, or never made.
        return false;
    }
}

/** Takes away the proof a process that is gone left, which would say so of another with its number. */
function dropLeftProof(file: string, pid: number): void
{
    if (isProofLeft(file, pid)) {
        rmSync(proofOf(file, pid), { force: true });
    }
}

/** Whether a file was written before this computer last started, as one a power cut left. */
function isBeforeStart(file: string): boolean
{
    try {
        return statSync(file).mtimeMs < Date.now() - uptime() * 1000 - startSlack;
    } catch {
        return false;
    }
}

/**
 * Gives the mark this process holds to another that goes on with its work, by its pid; that one proves it is there, and lets it go. Written over in place, never emptied nor replaced:
 * either would show it for a moment as nobody's, and another window would take it.
 */
export function passMark(file: string, pid: number): void
{
    if (markHolder(file) !== process.pid) {
        return;
    }

    dropLeftProof(file, pid);
    const mark = openSync(file, "r+");

    try {
        // Spaces over what is left of a longer number.
        writeSync(mark, String(pid).padEnd(String(process.pid).length), 0);
    } finally {
        closeSync(mark);
    }

    if (pid !== process.pid) {
        dropProof(file);
    }
}

/** Lets the mark go, when this process holds it. */
export function releaseMark(file: string): void
{
    if (markHolder(file) === process.pid) {
        rmSync(file, { force: true });
    }

    dropProof(file);
}

function dropStaleMark(file: string): void
{
    try {
        const stale = readFileSync(file, "utf8");

        if (markHolder(file) === undefined && readFileSync(file, "utf8") === stale) {
            rmSync(file, { force: true });
            dropLeftProof(file, Number(stale));
        }
    } catch {
        // Gone already, or taken away by another process at the same time.
    }
}
