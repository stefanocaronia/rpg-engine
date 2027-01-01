// The files as a command sees them (D-137, D-194): each read at most once in a call, kept as its text and as what it reads as, frozen; what the command writes
// updates what is kept. A command runs inside its store, and the modules reach it with files(): the MCP server will keep one for a whole session.
import { AsyncLocalStorage } from "node:async_hooks";
import { appendFileSync, closeSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileOrder, filesIn } from "./files.ts";
import { frozen } from "./frozen.ts";
import { Refusal } from "./refusal.ts";

/** What a store keeps of a file: its text, undefined when there is no file, and what it read as, by kind of reading. */
interface Kept
{
    text: string | undefined;
    readings: Map<string, { value: unknown; } | { error: unknown; }>;
}

/** A file changed inside allOrNothing and not on the disk yet: its text before, undefined for a new file, its text now, undefined once removed, and whether text was only added to it. */
interface Held
{
    before: string | undefined;
    text: string | undefined;
    added: boolean;
}

/**
 * The files of the installed game systems, kept for the whole process while none changes after it was read: a process that runs many calls, as the tests do,
 * reads and parses a system's pages once (D-194). Only a store given the systems' folders uses them.
 */
const packageFiles = new Map<string, { readAt: number; entry: Kept; }>();

// A file changed this close to its reading may change again within the same tick of the disk's clock: it is read again until it is older, as git does.
const racyMilliseconds = 2000;

// Why the system refuses to write a file, by its code, and what to do about it.
const lockedFile = "is read-only, or another program has it open: let it be written, or close that program, then try again";
const refusedWrites: Record<string, string> = {
    EPERM: lockedFile,
    EACCES: lockedFile,
    EBUSY: lockedFile,
    EROFS: "is on a disk that cannot be written: move the campaign to one that can, then try again",
    ENOSPC: "does not fit, as the disk is full: free some space, then try again",
    EISDIR: "is a folder where the engine writes a file: move the folder away, then try again",
};

/** What allOrNothing says when a file stopped it and another could not be put back: the one case in which something changed. */
class HalfWritten extends Error
{}

/** The files of a call, read once and kept: a module asks for them through files(). */
export class FileStore
{
    protected readonly kept = new Map<string, Kept>();
    private readonly packages: string[];
    protected readonly listings = new Map<string, string[]>();
    private readonly remembered = new Map<string, { value: unknown; dependsOn: (path: string) => boolean; }>();
    protected held: Map<string, Held> | undefined;

    /** `packages` are the folders of the installed game systems, whose files the process keeps from one call to the next while they do not change. */
    constructor(packages: string[] = [])
    {
        this.packages = packages.map((folder) => resolve(folder));
    }

    /** The text of a file; undefined when there is none. */
    text(path: string): string | undefined
    {
        return this.entry(path).text;
    }

    /** Whether there is a file at `path`. */
    exists(path: string): boolean
    {
        return this.text(path) !== undefined;
    }

    /**
     * What a file reads as, through `parse`, by a kind of reading such as "page": kept frozen until the file changes, and a reading that failed fails again
     * the same way. Undefined when there is no file.
     */
    read<T>(path: string, kind: string, parse: (text: string) => T): T | undefined
    {
        const entry = this.entry(path);

        if (entry.text === undefined) {
            return undefined;
        }

        let reading = entry.readings.get(kind);

        if (reading === undefined) {
            try {
                reading = { value: frozen(parse(entry.text)) };
            } catch (error) {
                reading = { error };
            }

            entry.readings.set(kind, reading);
        }

        if ("error" in reading) {
            throw reading.error;
        }

        return reading.value as T;
    }

    /** The files in `folder` and in the folders inside it whose names `keep` takes, listed once. */
    files(folder: string, keep: (name: string) => boolean): string[]
    {
        const key = resolve(folder);
        let listing = this.listings.get(key);

        if (listing === undefined) {
            listing = filesIn(key, () => true);
            this.listings.set(key, listing);
            this.onKept(key);
        }

        return listing.filter((path) => keep(basename(path)));
    }

    /** The files and folders right inside `folder`, as they are now, by name; none when there is no such folder. */
    entries(folder: string): { name: string; isFolder: boolean; }[]
    {
        return existsSync(folder) && statSync(folder).isDirectory()
            ? readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isFile() || entry.isDirectory()).map((entry) => ({ name: entry.name, isFolder: entry.isDirectory() }))
            : [];
    }

    /** Whether `path` is a link as it is now: a symbolic link or a junction, or a file with another name elsewhere, a hard link. */
    isLink(path: string): boolean
    {
        const stats = lstatSync(path, { throwIfNoEntry: false });
        return stats !== undefined && (stats.isSymbolicLink() || (stats.isFile() && stats.nlink > 1));
    }

    /** The links right inside `folder`, as they are now, by name, which entries leaves out; none when there is no such folder. */
    links(folder: string): string[]
    {
        return existsSync(folder) && statSync(folder).isDirectory() ? readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isSymbolicLink()).map((entry) => entry.name) : [];
    }

    /** A file's bytes as they are now, as a save holds them, or only its first `length`; undefined when there is no file. */
    bytes(path: string, length?: number): Uint8Array | undefined
    {
        if (!existsSync(path)) {
            return undefined;
        }

        return length === undefined ? new Uint8Array(readFileSync(path)) : firstBytes(path, length);
    }

    /** The text of a file as it is now, for a command about to write it: in a call, the text the call reads; a session checks the disk (D-193). */
    fresh(path: string): string | undefined
    {
        return this.text(path);
    }

    /**
     * The files read so far as they are now, for who reads them again later, as a turn of a fight left them (T-644): no change after shows in it. The texts and
     * what they read as are shared, never copied; a file never read before is read then.
     */
    asNow(): FileStore
    {
        const copy = new FileStore(this.packages);
        this.kept.forEach((entry, path) => copy.kept.set(path, entry));
        this.listings.forEach((listing, folder) => copy.listings.set(folder, [...listing]));
        this.remembered.forEach((value, key) => copy.remembered.set(key, value));
        return copy;
    }

    /** Keeps the files of a campaign up to date for later calls: only the store of a session does (D-193). */
    track(_root: string): void
    {
    }

    /** A file, or the listing of a folder, that the store keeps from now on: a session tells what lasts from a call to the next (D-193). */
    protected onKept(_path: string): void
    {
    }

    /**
     * A value built from the files, such as the world, kept until something changes that `dependsOn` takes: a file, or a folder that may hold one. A build
     * that fails is not kept.
     */
    remember<T>(key: string, dependsOn: (path: string) => boolean, build: () => T): T
    {
        const kept = this.remembered.get(key);

        if (kept !== undefined) {
            return kept.value as T;
        }

        const value = build();
        this.remembered.set(key, { value, dependsOn });
        return value;
    }

    /**
     * Runs `work`, which reads what it writes, and puts on the disk what it wrote and appended only once it is done: when it throws, or a file cannot be
     * written, every file is as it was, and the error of one that had begun to write says so. Only text is held, written, removed or moved: `work` must not write bytes nor touch folders, nor wait.
     */
    allOrNothing<T>(work: () => T): T
    {
        if (this.held !== undefined) {
            return work();
        }

        const held = new Map<string, Held>();
        this.held = held;

        try {
            const result = work();
            this.release(held);
            this.writeAll(held);
            return result;
        } catch (error) {
            throw held.size === 0 ? error : withNothingChanged(error);
        } finally {
            this.release(held);
        }
    }

    /** Writes a file, with the folders it needs. */
    write(path: string, text: string): void
    {
        refuseLinked(path);

        if (this.held !== undefined) {
            this.hold(this.held, path, text, false);
            return;
        }

        onDisk(path, () => {
            mkdirSync(dirname(path), { recursive: true });
            writeFileSync(path, text, "utf8");
        });
        this.changed(path, { text }, true);
        markWritten();
    }

    /** Writes a file's bytes as they are, with the folders it needs, as a save gives them back: what the store kept of it is read again. */
    writeBytes(path: string, bytes: Uint8Array): void
    {
        refuseLinked(path);
        onDisk(path, () => {
            mkdirSync(dirname(path), { recursive: true });
            writeFileSync(path, bytes);
        });
        this.changed(path, undefined, true);
        markWritten();
    }

    /** Adds text at the end of a file, as the log grows. */
    append(path: string, text: string): void
    {
        refuseLinked(path);

        if (this.held !== undefined) {
            this.hold(this.held, path, `${this.text(path) ?? ""}${text}`, true);
            return;
        }

        const before = this.kept.get(resolve(path));
        onDisk(path, () => appendFileSync(path, text, "utf8"));
        // A file never read stays to be read: what is kept of it would be only its end.
        this.changed(path, before === undefined ? undefined : { text: `${before.text ?? ""}${text}` }, true);
        markWritten();
    }

    /** Makes a folder, with those it needs, if it is not there. */
    makeFolder(path: string): void
    {
        mkdirSync(path, { recursive: true });
    }

    /** How many bytes a file has, as the disk says now, without reading it; undefined when there is none. */
    size(path: string): number | undefined
    {
        return existsSync(path) && statSync(path).isFile() ? statSync(path).size : undefined;
    }

    /** When a file or a folder last changed, in milliseconds, as the disk says now; undefined when there is none. */
    modified(path: string): number | undefined
    {
        return existsSync(path) ? statSync(path).mtimeMs : undefined;
    }

    /** Removes a file. */
    remove(path: string): void
    {
        if (this.held !== undefined && this.exists(path)) {
            this.hold(this.held, path, undefined, false);
            return;
        }

        onDisk(path, () => rmSync(path));
        this.changed(path, { text: undefined }, false);
        markWritten();
    }

    /** Removes a folder with all it holds, if it is there: what the store kept of it goes too. */
    removeFolder(path: string): void
    {
        rmSync(path, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
        this.refresh(path);
        markWritten();
    }

    /** Moves a file or a folder to a path of the same disk where nothing is, in one step: no one reads it half there. Inside allOrNothing, a file of text alone. */
    move(from: string, to: string): void
    {
        const text = this.held === undefined ? undefined : this.text(from);

        if (text !== undefined) {
            this.write(to, text);
            this.remove(from);
            return;
        }

        renameSync(from, to);
        this.refresh(from);
        this.refresh(to);
        markWritten();
    }

    /** Keeps a file's new text, or that it is gone, for the reads that follow, and off the disk. */
    private hold(held: Map<string, Held>, path: string, text: string | undefined, added: boolean): void
    {
        const key = resolve(path);
        const earlier = held.get(key);
        // A name that changes only its case is, on Windows and macOS, the file just removed: none by the new name was there.
        const renamed = [...held.values()].some((other) => other.text === undefined) && existsSync(key) && basename(realpathSync.native(key)) !== basename(key);
        held.set(key, { before: earlier !== undefined ? earlier.before : renamed ? undefined : this.text(key), text, added: added && earlier?.added !== false });
        this.changed(key, { text }, text !== undefined);
    }

    /** Stops holding: the store reads again the files as they are on the disk. */
    private release(held: Map<string, Held>): void
    {
        if (this.held === held) {
            this.held = undefined;
            held.forEach(({ before }, path) => this.changed(path, { text: before }, before !== undefined));
        }
    }

    /**
     * Puts the files held on the disk in the order the command changed them, the log and any other only added to last, since what is added is not taken back;
     * one that fails puts back those before it, the last first: where a name changes only its case, the old file and the new one are the same.
     */
    private writeAll(held: Map<string, Held>): void
    {
        const written: [string, Held][] = [];

        const settle = (path: string, text: string | undefined): void => {
            if (text !== undefined) {
                this.write(path, text);
            } else if (existsSync(path)) {
                this.remove(path);
            }
        };

        try {
            for (const [path, file] of [...held].sort(([, first], [, second]) => Number(first.added) - Number(second.added))) {
                if (file.added) {
                    this.append(path, (file.text ?? "").slice(file.before?.length ?? 0));
                } else {
                    settle(path, file.text);
                }

                written.push([path, file]);
            }
        } catch (error) {
            const left = written.reverse().flatMap(([path, { before }]) => {
                try {
                    settle(path, before);
                    return [];
                } catch {
                    return [path];
                }
            });
            throw left.length === 0
                ? error
                : new HalfWritten(
                    `${error instanceof Error ? error.message : String(error)}. These could not be put back as they were, and hold what the command wrote: ${left.join(", ")}. Look at them with show and validate, and mend them by hand.`,
                    { cause: error },
                );
        }
    }

    protected entry(path: string): Kept
    {
        const key = resolve(path);
        let entry = this.kept.get(key);

        if (entry === undefined) {
            entry = this.packageEntry(key) ?? { text: readText(key), readings: new Map() };
            this.kept.set(key, entry);
            this.onKept(key);
        }

        return entry;
    }

    /**
     * A file of an installed game system as the process last read it, while it has not changed since, nor in the two seconds before; undefined for any other
     * file. The first reading asks the disk nothing more: a call from the command line, the only one of its process, pays nothing for it.
     */
    private packageEntry(path: string): Kept | undefined
    {
        if (!this.packages.some((folder) => isInside(folder, path))) {
            return undefined;
        }

        const known = packageFiles.get(path);

        if (known !== undefined && !changedSince(path, known.readAt)) {
            return known.entry;
        }

        const readAt = Date.now();
        const entry: Kept = { text: readText(path), readings: new Map() };
        packageFiles.set(path, { readAt, entry });
        return entry;
    }

    /**
     * What is kept of a file after a change: its new text and no readings, or nothing, to read it again, when its text is not known; whether it is in the
     * listings of the folders that hold it; and no value remembered from it.
     */
    protected changed(path: string, now: { text: string | undefined; } | undefined, exists: boolean): void
    {
        const key = resolve(path);

        if (now === undefined) {
            this.kept.delete(key);
        } else {
            this.kept.set(key, { text: now.text, readings: new Map() });
            this.onKept(key);
        }

        this.forgetBuiltFrom(key);

        for (const [folder, listing] of this.listings) {
            const inside = isInside(folder, key);
            const listed = listing.includes(key);

            if (inside && exists && !listed) {
                listing.push(key);
                listing.sort(fileOrder);
            } else if (inside && !exists && listed) {
                listing.splice(listing.indexOf(key), 1);
            }
        }
    }

    /** Forgets what it keeps of a folder's files and listings, and the values remembered from them, as after another program wrote there, npm installing a package (D-436). */
    refresh(folder: string): void
    {
        const root = resolve(folder);
        const within = (path: string): boolean => path === root || isInside(root, path);
        [...this.kept.keys()].filter(within).forEach((path) => this.kept.delete(path));
        [...packageFiles.keys()].filter(within).forEach((path) => packageFiles.delete(path));
        [...this.listings.keys()].filter((path) => within(path) || isInside(path, root)).forEach((path) => this.listings.delete(path));
        this.forgetBuiltFrom(root);
    }

    /** Forgets the values remembered from a file. */
    protected forgetBuiltFrom(path: string): void
    {
        for (const [key, value] of this.remembered) {
            if (value.dependsOn(path)) {
                this.remembered.delete(key);
            }
        }
    }
}

// The running call: its store, and whether it wrote a file yet, its own even when a session's store serves several calls at once (D-196).
const running = new AsyncLocalStorage<{ store: FileStore; wrote: boolean; }>();

/** The store of the running command; outside one, a new store for each use, which reads the files as they are. */
export function files(): FileStore
{
    return running.getStore()?.store ?? new FileStore();
}

/** Runs `work` in the running call's store, putting on the disk all it wrote or nothing; what stops it says that nothing changed, even before its first write. */
export function allOrNothing<T>(work: () => T): T
{
    try {
        return files().allOrNothing(work);
    } catch (error) {
        throw withNothingChanged(error);
    }
}

/** Runs `work` with `store` as the store its modules read and write through; a command run inside another keeps that one's. */
export function withFiles<T>(store: FileStore, work: () => T): T
{
    return running.getStore() === undefined ? running.run({ store, wrote: false }, work) : work();
}

/** Runs `work` with `store` even inside another call: for work on files that a program of its own also writes, whose state the call's store would not know. */
export function withOwnFiles<T>(store: FileStore, work: () => T): T
{
    return running.run({ store, wrote: false }, work);
}

/** Whether the running call has written a file yet; false outside a call. */
export function wroteInCall(): boolean
{
    return running.getStore()?.wrote === true;
}

/** Whether a path is inside a folder, below it: a folder named like "..notes" is inside too. */
export function isInside(folder: string, path: string): boolean
{
    const below = relative(folder, path);
    return below !== "" && below !== ".." && !below.startsWith(`..${sep}`) && !isAbsolute(below);
}

/** The text of a file, or undefined when there is none: a folder or a file that cannot be read fails as before. */
export function readText(path: string): string | undefined
{
    try {
        return readFileSync(path, "utf8");
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            return undefined;
        }

        throw error;
    }
}

/**
 * Whether a file changed after it was read, or in the two seconds before, or is gone; or was put there after, as a copy, which on Windows keeps the date its
 * source was written (T-683).
 */
function changedSince(path: string, readAt: number): boolean
{
    const stats = statSync(path, { throwIfNoEntry: false });
    return stats === undefined || stats.mtimeMs >= readAt - racyMilliseconds || Math.floor(stats.ctimeMs) > readAt;
}

/** The first `length` bytes of a file, or all of a shorter one, read without the rest. */
function firstBytes(path: string, length: number): Uint8Array
{
    const handle = openSync(path, "r");

    try {
        const bytes = new Uint8Array(length);
        return bytes.subarray(0, readSync(handle, bytes, 0, length, 0));
    } finally {
        closeSync(handle);
    }
}

/** Notes that the running call wrote a file, which a stop before its next write says (D-196). */
function markWritten(): void
{
    const call = running.getStore();

    if (call !== undefined) {
        call.wrote = true;
    }
}

/** Runs a write of a file; where the system refuses it, the error says in words what stopped it and what to do, and keeps the system's code. */
function onDisk(path: string, write: () => void): void
{
    try {
        write();
    } catch (error) {
        const code = (error as NodeJS.ErrnoException).code ?? "";
        const why = Object.hasOwn(refusedWrites, code) ? refusedWrites[code] : undefined;
        throw why === undefined ? error : Object.assign(new Error(`${path} ${why} (${code})`, { cause: error }), { code });
    }
}

/** An error whose message ends saying that nothing changed, with the code and the values of a refusal. */
function withNothingChanged(error: unknown): unknown
{
    const why = error instanceof Error ? error.message : String(error);

    if (error instanceof HalfWritten || /Nothing (changed|moved|written)\.$/.test(why)) {
        return error;
    }

    const message = `${why.replace(/\.$/, "")}. Nothing changed.`;
    return error instanceof Refusal ? new Refusal(message, error.code, error.values) : new Error(message, { cause: error });
}

/** Throws for a file that is a link, a symbolic one or a hard link: what is written there would land in a file somewhere else. */
function refuseLinked(path: string): void
{
    const stats = lstatSync(path, { throwIfNoEntry: false });

    if (stats !== undefined && (stats.isSymbolicLink() || (stats.isFile() && stats.nlink > 1))) {
        throw new Error(`${path} is a link to a file somewhere else, and what is written there would land in that file: replace it with a copy of its own. Nothing was written to it.`);
    }
}
