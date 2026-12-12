// A pace shared by every process of this computer, as a server that takes one request a second asks (CIT-13): the time the next request goes is kept in a
// file they all read, written under a short lock before the request goes, so that two processes never go in the same gap.
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/** The clock and the wait of a pace, which the tests give. */
export interface PaceClock
{
    now(): number;
    pause(milliseconds: number): Promise<void>;
}

// How long a process waits for the lock another holds, and how many times, before it takes it as left by a process that ended while holding it.
const lockRetry = 20;
const lockTries = 100;

// A time further ahead than this is no request's own, but a clock set back or a file written by hand: it is not waited for.
const furthestAhead = 60_000;

/**
 * Waits until `gap` ms after the request before, of any process that keeps its time in `file`: this one's time is written first, so that a process that
 * reads the file after it waits after it. A folder that cannot be written leaves only this process's own wait, never an error.
 */
export async function keepPace(file: string, gap: number, clock: PaceClock): Promise<void>
{
    const lock = `${file}.lock`;
    const own = `${process.pid} ${randomUUID()}`;
    const held = await waitLock(lock, own, clock);
    const now = clock.now();
    let at = now;

    try {
        const last = readTime(file);
        at = last === undefined || last - now > furthestAhead ? now : Math.max(now, last + gap);
        writeTime(file, at);
    } finally {
        releaseLock(lock, own, held);
    }

    if (at > now) {
        await clock.pause(at - now);
    }
}

/**
 * Takes the lock, waiting while another process writes its time, so that this one goes after it; held this long, it was left by a process that ended while
 * holding it, and is taken over once. None where its folder cannot be written.
 */
async function waitLock(lock: string, own: string, clock: PaceClock): Promise<"held" | "none">
{
    try {
        mkdirSync(dirname(lock), { recursive: true });
    } catch {
        return "none";
    }

    for (let tries = 1; tries <= lockTries; tries++) {
        const held = takeLock(lock, own);

        if (held !== "busy") {
            return held;
        }

        if (tries < lockTries) {
            await clock.pause(lockRetry);
        }
    }

    try {
        rmSync(lock, { force: true });
    } catch {
        // Held still, as by a program that keeps it open: this process goes without it.
    }

    return takeLock(lock, own) === "held" ? "held" : "none";
}

/** Takes the lock: held, busy while another process holds it, or none where it cannot be written. */
function takeLock(lock: string, own: string): "held" | "busy" | "none"
{
    try {
        // Written only where none is there: of two processes in the same instant, one takes it.
        writeFileSync(lock, own, { flag: "wx" });
        return "held";
    } catch (error) {
        // Windows refuses a new file where one is being taken away.
        return ["EEXIST", "EPERM", "EBUSY"].includes((error as NodeJS.ErrnoException).code ?? "") ? "busy" : "none";
    }
}

/** Lets the lock go, only while it is still this process's own. */
function releaseLock(lock: string, own: string, held: "held" | "none"): void
{
    try {
        if (held === "held" && readFileSync(lock, "utf8") === own) {
            rmSync(lock, { force: true });
        }
    } catch {
        // Gone already.
    }
}

function readTime(file: string): number | undefined
{
    try {
        const time = Number(readFileSync(file, "utf8").trim());
        return Number.isFinite(time) && time > 0 ? time : undefined;
    } catch {
        return undefined;
    }
}

function writeTime(file: string, time: number): void
{
    try {
        writeFileSync(file, String(time));
    } catch {
        // A file that cannot be written keeps no pace with the others, and stops nothing.
    }
}
