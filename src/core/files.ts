// The files of a folder and of the folders inside it, listed one folder at a time: listing a whole tree at once looks at every file again on Windows (D-194).
import { createHash } from "node:crypto";
import { closeSync, existsSync, lstatSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { largestRange } from "./download.ts";
import { codeAndBase } from "./language.ts";

/** The full paths of `folder` and of the folders inside it, however deep; none when there is no such folder. */
export function foldersIn(folder: string): string[]
{
    const folders = existsSync(folder) && statSync(folder).isDirectory() ? [folder] : [];

    for (let index = 0; index < folders.length; index++) {
        for (const entry of readdirSync(folders[index], { withFileTypes: true }).filter((candidate) => candidate.isDirectory())) {
            folders.push(join(folders[index], entry.name));
        }
    }

    return folders;
}

/** The full paths of the files in `folder` and in the folders inside it whose names `keep` takes; none when there is no such folder. */
export function filesIn(folder: string, keep: (name: string) => boolean): string[]
{
    const files: string[] = [];
    const folders = existsSync(folder) && statSync(folder).isDirectory() ? [folder] : [];

    for (let index = 0; index < folders.length; index++) {
        for (const entry of readdirSync(folders[index], { withFileTypes: true })) {
            const path = join(folders[index], entry.name);

            if (entry.isDirectory()) {
                folders.push(path);
            } else if (entry.isFile() && keep(entry.name)) {
                files.push(path);
            }
        }
    }

    return files.sort(fileOrder);
}

/** The order of a folder's files, the same on every system: those nearer the folder first, then by path, as Windows lists them, case aside. */
export function fileOrder(first: string, second: string): number
{
    const depth = (path: string): number => path.split(sep).length;
    const [one, other] = [first.toUpperCase(), second.toUpperCase()];
    return depth(first) - depth(second) || (one < other ? -1 : one > other ? 1 : first < second ? -1 : first > second ? 1 : 0);
}

/** Where a game system keeps its text in a language, translations/it, by the language's code or its base one (D-542); undefined when it has none. */
export function translationFolder(folder: string, language: string | undefined): string | undefined
{
    return codeAndBase(language ?? "").map((one) => join(folder, "translations", one)).find((path) => existsSync(path) && statSync(path).isDirectory());
}

/**
 * The folders of the packages in these folders of npm's, in their scopes' folders too (@rpgengine/weather), links to folders included, as npm links a package
 * installed from a folder (D-441); never followed further.
 */
export function packageFoldersIn(folders: string[]): string[]
{
    const children = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory() || isLinkedFolder(join(folder, entry.name))).map((entry) => join(folder, entry.name)).sort();
    return folders.filter((folder) => existsSync(folder)).flatMap((folder) => {
        const chosen = chosenPackages(folder);
        const found = children(folder).flatMap((child) => (basename(child).startsWith("@") ? children(child) : [child]));
        const named = (child: string): string => relative(folder, child).split(sep).join("/");
        // Only the packages the player installed: one npm brought as another's dependency is never theirs to use (D-485). In npm's folder a package is
        // where its name puts it: one whose package.json names another, as an alias that says it is ours, is no package at all.
        const fits = (child: string): boolean => basename(folder) !== "node_modules" || [undefined, named(child)].includes(manifestName(child));
        return found.filter((child) => (chosen === undefined || chosen.has(named(child))) && fits(child));
    });
}

/**
 * A path by the folders it really is in, through any link on the way, as Node resolves a module; one not there yet by the real path of the folder it would be
 * in, as /var is /private/var on macOS.
 */
export function realPath(path: string): string
{
    try {
        return realpathSync(path);
    } catch {
        const folder = dirname(path);
        return folder === path ? path : join(realPath(folder), basename(path));
    }
}

/** A campaign's print, from its folder: the same however the path is written, through a link too, as /var for /private/var on macOS. */
export function campaignPrint(root: string): string
{
    return createHash("sha256").update(realPath(root).replaceAll("\\", "/").toLowerCase()).digest("hex").slice(0, 16);
}

/**
 * Whether a package of npm's folder came from a folder or a file of this computer, never from npm (D-441, D-452): npm's package.json names it as file:, or it
 * is a link to the folder. Such a package is never verified, whatever its name.
 */
export function installedFromFolder(folder: string): boolean
{
    const parts = resolve(folder).split(sep);
    const at = parts.lastIndexOf("node_modules");

    try {
        if (lstatSync(folder).isSymbolicLink()) {
            return true;
        }

        if (at < 0) {
            return false;
        }

        const read = JSON.parse(readFileSync(join(parts.slice(0, at).join(sep), "package.json"), "utf8")) as { dependencies?: Record<string, unknown>; };
        const spec = read.dependencies?.[parts.slice(at + 1).join("/")];
        return typeof spec === "string" && /^(file|link):/.test(spec);
    } catch {
        return false;
    }
}

/** The name npm installed a package by, as @scope/name from node_modules/@scope/name; undefined for a folder that is no package of npm's own folder. */
export function npmPackageName(folder: string): string | undefined
{
    const parts = resolve(folder).split(sep);
    const name = parts.slice(parts.lastIndexOf("node_modules") + 1);
    const fits = parts.includes("node_modules") && (name.length === 1 || (name.length === 2 && name[0].startsWith("@")));
    return fits ? name.join("/") : undefined;
}

/**
 * The packages the player installed in a folder of npm's, as the package.json beside it lists them; undefined where there is none, as for the engine's own
 * systems or a test's folder.
 */
function chosenPackages(folder: string): Set<string> | undefined
{
    if (basename(folder) !== "node_modules") {
        return undefined;
    }

    try {
        const read = JSON.parse(readFileSync(join(folder, "..", "package.json"), "utf8")) as { dependencies?: Record<string, unknown>; };
        return read.dependencies === undefined ? undefined : new Set(Object.keys(read.dependencies));
    } catch {
        return undefined;
    }
}

function isLinkedFolder(path: string): boolean
{
    try {
        return lstatSync(path).isSymbolicLink() && statSync(path).isDirectory();
    } catch {
        return false;
    }
}

// What a print of a folder passes over: what a repository and its tools keep.
const unprinted = new Set([".git", "node_modules"]);

/** A file as the disk has it now, links followed: what changes when another takes its place, whatever date it was made with; undefined where it is not there. */
export function fileStamp(path: string): string | undefined
{
    try {
        const file = realpathSync(path);
        const { size, mtimeMs, ctimeMs } = statSync(file);
        return `${file}|${size}|${mtimeMs}|${ctimeMs}`;
    } catch {
        return undefined;
    }
}

/**
 * A short print of the files under a folder as the disk has them now, which changes when one is written, added or taken away: their paths, sizes and times.
 * Nothing kept of a call or a session is read: what served a file before never says it is the same.
 */
export function diskPrint(folder: string): string
{
    const seen: string[] = [];

    const look = (at: string): void => {
        for (const entry of readdirSync(at, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
            const path = join(at, entry.name);

            if (entry.isDirectory() && !unprinted.has(entry.name)) {
                look(path);
            } else if (entry.isFile()) {
                const { size, mtimeMs } = statSync(path);
                seen.push(`${path.slice(folder.length)}:${size}:${Math.round(mtimeMs)}`);
            }
        }
    };

    try {
        look(folder);
    } catch {
        // A folder that does not read has nothing to print.
    }

    return createHash("sha1").update(seen.join("\n")).digest("base64url").slice(0, 10);
}

/** The name a package's package.json gives itself; undefined when it gives none that reads. */
function manifestName(folder: string): string | undefined
{
    try {
        const read = JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as { name?: unknown; };
        return typeof read.name === "string" ? read.name : undefined;
    } catch {
        return undefined;
    }
}

/**
 * Whether a bin named as a program, `.exe`, holds none: Claude Code's and OpenCode's packages ship a few lines of shell there, which their own setup replaces
 * with the program; npm 12 runs no setup unasked.
 */
export function isProgramStub(file: string): boolean
{
    if (!/\.exe$/i.test(file)) {
        return false;
    }

    const start = Buffer.alloc(4);
    let handle: number | undefined;

    try {
        handle = openSync(file, "r");
        const read = readSync(handle, start, 0, 4, 0);
        const magic = start.subarray(0, read).toString("hex");
        // A program of Windows, Linux or macOS, by its first bytes.
        return !/^(4d5a|7f454c46|feedface|feedfacf|cefaedfe|cffaedfe|cafebabe)/.test(magic);
    } catch {
        return true;
    } finally {
        if (handle !== undefined) {
            closeSync(handle);
        }
    }
}

/** `length` bytes of a file from `offset`, fewer at its end, as a map's archive is read by ranges (CIT-10); throws, saying why, when it cannot be read. */
export function fileRange(file: string, offset: number, length: number): Uint8Array
{
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0 || length > largestRange) {
        throw new Error(`${file} is asked for ${Math.round(length / 1024)} KB at once, more than a range is read in`);
    }

    const bytes = Buffer.alloc(length);
    const handle = openSync(file, "r");

    try {
        return new Uint8Array(bytes.subarray(0, readSync(handle, bytes, 0, length, offset)));
    } finally {
        closeSync(handle);
    }
}
