// A package of data alone linked for its author, a theme or an avatar: its folder among the installed ones holds only the path of the author's own folder,
// which is read where it is, never copied; and a print of such folders, which changes when the author writes a file.
import { createHash } from "node:crypto";
import { join } from "node:path";
import { files } from "../store.ts";
import { isNameId } from "./id.ts";

/** The file of a linked package's folder among the installed ones: the absolute path of the author's folder, a line. */
export const linkFileName = ".link";

// The folders a print skips: what a repository and its tools keep, never the package's.
const skipped = new Set([".git", "node_modules"]);

/** The author's folder a package's folder among the installed ones links to, as it reads now; undefined when it links none. */
function linkedFolder(entry: string): string | undefined
{
    const bytes = files().bytes(join(entry, linkFileName));
    const path = bytes === undefined ? "" : new TextDecoder().decode(bytes).trim();
    return path === "" ? undefined : path;
}

/** The ids of the packages in this folder, each the name of its own, in order. */
export function installedIds(folder: string): string[]
{
    return files().entries(folder).filter((entry) => entry.isFolder && isNameId(entry.name)).map((entry) => entry.name).sort();
}

/** Where the package of this id is among those installed in a folder: the folder its files are read from, the author's when it is linked, and why it is gone; undefined when there is none. */
export function installedPlace(installed: string, id: string, kind: "theme" | "avatar"): { place: { id: string; entry: string; folder: string; linked?: true; }; gone?: string; } | undefined
{
    const entry = join(installed, id);

    if (!isNameId(id) || files().modified(entry) === undefined) {
        return undefined;
    }

    const linked = linkedFolder(entry);
    const place = linked === undefined ? { id, entry, folder: entry } : { id, entry, folder: linked, linked: true as const };
    return linked === undefined || files().modified(linked) !== undefined
        ? { place }
        : { place, gone: `the folder it is linked to, ${linked}, is gone: link it again with package install <its folder> --link, or take it away with package uninstall ${kind}:${id}` };
}

/** The authors' folders of the linked packages among those installed in this folder; none when none is linked. */
export function linkedFolders(installed: string): string[]
{
    return files().entries(installed).filter((entry) => entry.isFolder && !entry.name.startsWith(".")).flatMap((entry) => linkedFolder(join(installed, entry.name)) ?? []);
}

/** A short print of these folders' files, which changes when one is written, added or taken away: the newest change and how many there are, in each. */
export function folderPrint(folders: string[]): string
{
    const lines = folders.map((folder) => {
        const seen = { newest: 0, count: 0 };
        lookAt(folder, seen);
        return `${folder}:${seen.newest}:${seen.count}`;
    });
    return lines.length === 0 ? "" : createHash("sha1").update(lines.join("\n")).digest("base64url").slice(0, 10);
}

/** Counts the files under a folder, and keeps the newest time one of them or a folder changed. */
function lookAt(folder: string, seen: { newest: number; count: number; }): void
{
    seen.newest = Math.max(seen.newest, files().modified(folder) ?? 0);

    for (const entry of files().entries(folder)) {
        const path = join(folder, entry.name);

        if (entry.isFolder && !skipped.has(entry.name)) {
            lookAt(path, seen);
        } else if (!entry.isFolder) {
            seen.count++;
            seen.newest = Math.max(seen.newest, files().modified(path) ?? 0);
        }
    }
}
