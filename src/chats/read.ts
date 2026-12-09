// The chats the AI hosts keep in their own folders, outside every campaign (T-225, T-482): the only files of this module read straight from the disk.
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { filesIn } from "../core/files.ts";

/** The chat files in a host's folder, `.jsonl`, right inside it or in the folders below with `deep`; none when there is no such folder. */
export function chatFiles(folder: string, deep: boolean): string[]
{
    return existsSync(folder) ? filesIn(folder, (name) => name.endsWith(".jsonl")).filter((path) => deep || resolve(dirname(path)) === resolve(folder)) : [];
}

/** Each line of a chat file read as JSON; a line that does not read, as one being written, is left out. */
export function jsonLines(path: string): unknown[]
{
    return readFileSync(path, "utf8").split("\n").flatMap((line) => {
        try {
            return line.trim() === "" ? [] : [JSON.parse(line) as unknown];
        } catch {
            return [];
        }
    });
}

/** The first line of a chat file read as JSON, without reading the rest; undefined when it does not read. */
export function firstJsonLine(path: string): unknown
{
    const handle = openSync(path, "r");

    try {
        let text = "";
        const buffer = Buffer.alloc(65_536);

        // The first line of a long chat can hold the host's whole instructions: read until it ends, a megabyte at most.
        while (!text.includes("\n") && text.length < 1_048_576) {
            const read = readSync(handle, buffer, 0, buffer.length, null);

            if (read === 0) {
                break;
            }

            text += buffer.toString("utf8", 0, read);
        }

        return JSON.parse(text.split("\n")[0] ?? "") as unknown;
    } catch {
        return undefined;
    } finally {
        closeSync(handle);
    }
}

/** Whether there is a chat file at `path`. */
export function isFile(path: string): boolean
{
    return existsSync(path);
}

/** When a chat file last changed, in milliseconds. */
export function modifiedAt(path: string): number
{
    return statSync(path).mtimeMs;
}

/** A host's database of its chats, as Antigravity's list of them and OpenCode's whole store: the rows a query reads there. */
export interface ChatDatabase
{
    rows(query: string, ...values: (string | number)[]): Record<string, unknown>[];
}

/**
 * Runs `read` on the SQLite database at `path`, opened only for reading and closed at once, while its host may write it; undefined where there is no such
 * file, or it does not read as `read` expects, as an older host's tables.
 */
export function readDatabase<T>(path: string, read: (database: ChatDatabase) => T): T | undefined
{
    if (!existsSync(path)) {
        return undefined;
    }

    try {
        // Loaded only where a host keeps such a file.
        const { DatabaseSync } = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
        const database = new DatabaseSync(path, { readOnly: true, timeout: 1000 });

        try {
            return read({ rows: (query, ...values) => database.prepare(query).all(...values) as Record<string, unknown>[] });
        } finally {
            database.close();
        }
    } catch {
        return undefined;
    }
}

/** Whether two paths name the same folder: in any case on Windows. */
export function samePlace(one: string, other: string, platform: string): boolean
{
    const key = (path: string): string => (platform === "win32" ? resolve(path).toLowerCase() : resolve(path));
    return key(one) === key(other);
}
